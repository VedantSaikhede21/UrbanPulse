import asyncio
import json as _json
import os
import re
import uuid
from typing import List, Literal, Optional

from fastapi import FastAPI, Depends, Header, HTTPException, UploadFile, File, Request, Query, BackgroundTasks
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.limiter import limiter
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import queue
from app.agents import runtime
from app.auth import scope
from app.auth.deps import AuthUser, get_current_user
from app.config import settings
from app.db.session import SessionLocal, get_db
from app.db.models import Citizen, Officer, Ticket
from app.logging import configure_logging
from app.routers.access import router as access_router
from app.routers.analytics import router as analytics_router
from app.routers.geocode import router as geocode_router
from app.routers.agents import router as agents_router
from app.routers.preferences import router as preferences_router
from app.routers.residents import router as residents_router
from app.routers.whatsapp import router as whatsapp_router
from app.sentry import init_sentry
from app.services import (
    agent_logs, audit, cache, evidence, notifications, officers, phone_link, pipeline, scoring, tickets,
)
from app.services.image_opt import read_gps
from app.services.storage import get_storage
from app.services.twilio_service import validate_file_signature
from app.routers.health import router as health_router
from app.schemas.auth import MeResponse
from app.schemas.tickets import NotificationOut, TicketOut, PublicTicketOut
from app.schemas.audit import AuditOut
from app.schemas.officers import (
    OfficerOut,
    CreateOfficerRequest,
    UpdateOfficerRequest,
    AssignTicketRequest,
)
from app.schemas.upload import UploadResponse
from app.services.tickets import VALID_TICKET_STATUSES

# Constants
ANONYMOUS_USER_ID = "00000000-0000-0000-0000-000000000000"
STAFF_ROLES = ("officer", "dept_head", "admin", "super_admin")
MANAGER_ROLES = ("admin", "super_admin")

# Sentry first — must run before any module-level work that could
# raise (FastAPI app construction, structlog init). The function is
# a no-op when SENTRY_DSN is unset, so dev / CI / tests are
# unaffected. Initialising the API process with runtime="api" so
# the worker process can later init with runtime="worker" and the
# two streams are separable in the dashboard.
init_sentry(runtime="api")

app = FastAPI(
    title="UrbanPulse AI Backend",
    description="Multi-agent civic infrastructure triage and routing platform backend",
    version="0.2.0",
)

# Install the central structlog configuration before any module emits
# a log line. Idempotent — calling again is a no-op, so the ARQ worker
# (which reimports app.main) is safe.
configure_logging()

# Rate limiting
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.include_router(health_router)
app.include_router(access_router)
app.include_router(analytics_router)
app.include_router(geocode_router)
app.include_router(agents_router)
app.include_router(preferences_router)
app.include_router(residents_router)
app.include_router(whatsapp_router)

MAX_UPLOAD_SIZE = 50 * 1024 * 1024  # 50 MB
CHUNK_SIZE = 1024 * 1024  # 1 MB chunks for streaming upload


@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    import traceback
    traceback.print_exc()
    # Forward to Sentry if initialised. The function is a no-op when
    # SENTRY_DSN is unset, so dev / tests are unaffected. The
    # ``before_send`` scrubber in app.sentry strips request bodies so
    # the citizen's phone number does not leave the process.
    from app.sentry import capture_exception
    capture_exception(exc, path=str(request.url), method=request.method)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.on_event("startup")
async def load_graphs():
    try:
        runtime.load_graphs()
    except Exception as e:
        import logging
        logging.error(f"Failed to load agent graphs: {e}")
        raise
    app.state.maintenance = asyncio.create_task(queue.maintenance_loop())


@app.on_event("shutdown")
async def stop_maintenance():
    app.state.maintenance.cancel()


BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Static-files mount for the LocalStorage dev fallback. When
# SUPABASE_STORAGE_BUCKET is set (production), media lives in
# Supabase Storage and these URLs are not used by the app — the
# serializer rewrites keys to signed URLs at read time. We still
# keep the mount active so a stale key (e.g. an old DB row that
# predates the migration) does not 500; it will just 404 from
# the disk.
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    max_age=7200,  # the browser asks permission again only every two hours
)


# ── Demo Seed Endpoint ────────────────────────────────


@app.post("/api/demo/seed")
async def demo_seed(current_user: AuthUser = Depends(get_current_user)):
    """Wipe and re-seed with demo data. Development mode and an admin only."""
    if settings.ENV != "development":
        raise HTTPException(status_code=403, detail="Demo seed is only available in development mode")
    if current_user.role not in MANAGER_ROLES:
        raise HTTPException(status_code=403, detail="Admin or super_admin role required")

    from app.db.seed import seed_db
    try:
        loop = asyncio.get_running_loop()
        await loop.run_in_executor(None, seed_db)
        return {"status": "ok", "message": "Database re-seeded successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Seed failed: {str(e)}")


# ── Request models ───────────────────────────────────────

class CreateTicketRequest(BaseModel):
    # status and priority are decided by the server; extra fields are ignored.
    category: str
    severity: str = "medium"
    description: Optional[str] = None
    latitude: float
    longitude: float
    original_media_url: Optional[str] = None
    voice_note_url: Optional[str] = None
    location_source: Optional[str] = "gps"

    @field_validator("latitude")
    @classmethod
    def validate_latitude(cls, v):
        if v < -90 or v > 90:
            raise ValueError("latitude must be between -90 and 90")
        return v

    @field_validator("longitude")
    @classmethod
    def validate_longitude(cls, v):
        if v < -180 or v > 180:
            raise ValueError("longitude must be between -180 and 180")
        return v


from app.services.tickets import VALID_TICKET_STATUSES


class ResolveTicketRequest(BaseModel):
    closure_media_url: str
    notes: Optional[str] = None


class UpdateTicketStatusRequest(BaseModel):
    status: str

    @field_validator("status")
    @classmethod
    def validate_status(cls, v):
        if v not in VALID_TICKET_STATUSES:
            raise ValueError(f"status must be one of {', '.join(VALID_TICKET_STATUSES)}")
        return v


# ── File Upload ───────────────────────────────────────────

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".mp4", ".mov", ".webm", ".mp3", ".wav", ".m4a", ".ogg", ".pdf"}
ALLOWED_MIME_TYPES = {
    "image/jpeg", "image/png", "image/webp",
    "video/mp4", "video/quicktime", "video/webm",
    "audio/mpeg", "audio/wav", "audio/mp4", "audio/x-m4a",
    "audio/webm", "audio/ogg", "audio/x-wav", "image/avif",
    "application/pdf"
}

# The stored name follows the content, not the client's file name: a photo may
# be re-encoded as JPEG, and the extension decides how it is served back.
EXTENSION_BY_MIME = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/avif": ".avif",
    "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm",
    "audio/mpeg": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a", "audio/webm": ".webm", "audio/ogg": ".ogg",
    "application/pdf": ".pdf",
}

async def read_validated_upload(file: UploadFile) -> tuple[bytes, str, str]:
    """Validate an uploaded file and return (content, ext, content_type).

    Shared by every upload route so a new endpoint cannot accidentally skip the
    magic-byte check or the size cap.
    """
    # Recorders send parameters, e.g. "audio/webm;codecs=opus".
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    ext = (os.path.splitext(file.filename or "file")[1] or ".bin").lower()
    if content_type in ("", "application/octet-stream"):
        # Some browsers do not know a camera file's type; go by its name.
        content_type = next((m for m, e in EXTENSION_BY_MIME.items() if e == ext), content_type)
    if content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=400, detail=f"MIME type {content_type} not allowed")
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type {ext} not allowed")

    # Stream upload into memory (cap-bounded). The whole file is
    # validated before it ever hits the storage backend, so we do
    # not need a streaming write to storage.
    chunks: list[bytes] = []
    total_size = 0
    while chunk := await file.read(CHUNK_SIZE):
        total_size += len(chunk)
        if total_size > MAX_UPLOAD_SIZE:
            raise HTTPException(status_code=413, detail=f"File exceeds maximum size of {MAX_UPLOAD_SIZE // (1024*1024)} MB")
        chunks.append(chunk)
    content = b"".join(chunks)
    if not content:
        raise HTTPException(status_code=400, detail="The file is empty")

    # Validate actual file type via magic bytes (signature check)
    # BEFORE we hand the bytes to the storage backend. This keeps
    # the same security guarantee as the previous local-disk path.
    if not validate_file_signature(content, ext):
        raise HTTPException(status_code=400, detail=f"File content does not match extension {ext} — possible type spoofing")

    # Phase 5: downscale / recompress image uploads before they
    # hit storage or get sent to Gemini. A 5 MB phone photo
    # becomes ~300 KB at 1600px long-edge JPEG q85. The
    # optimizer is a no-op for non-image content types and
    # returns the original bytes when Pillow is unavailable.
    try:
        from app.services.image_opt import optimize_image
        content, content_type = optimize_image(content, content_type)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid image: {e}")

    return content, EXTENSION_BY_MIME[content_type], content_type


@app.post("/api/upload", response_model=UploadResponse)
@limiter.limit("10/minute")
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    current_user: AuthUser = Depends(get_current_user),
):
    content, ext, content_type = await read_validated_upload(file)

    gps = None
    if content_type.startswith("image/"):
        # The stored copy has no metadata, so read the original again.
        await file.seek(0)
        gps = read_gps(await file.read())

    storage = get_storage()
    # Save the validated bytes through the configured backend. The
    # returned key is what gets stored in the database; main.py
    # never sees a real URL — that is the storage backend's job.
    key = await run_in_threadpool(storage.save_bytes, content, ext, content_type, prefix="uploads")
    return {
        "url": await run_in_threadpool(storage.public_url, key),
        "key": key,
        "latitude": gps[0] if gps else None,
        "longitude": gps[1] if gps else None,
    }


@app.post("/api/tickets/{ticket_id}/closure-media")
@limiter.limit("10/minute")
async def upload_closure_media(
    request: Request,
    ticket_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Store an officer's closure photo and return the key to submit.

    `closure_media_url` is what /resolve stores, so it is the permanent key;
    `url` is for preview only.

    The officer queue has always offered "Take / upload closure photo" as the
    primary way to close a ticket, but this endpoint did not exist, so that
    button returned 404 and only the secondary paste-a-link field worked. The
    photo is stored here but NOT attached to the ticket: the resolve endpoint
    owns that transition, because resolving is irreversible and starts the
    verification agents.
    """
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Only staff can upload closure evidence")

    try:
        ticket_uuid = uuid.UUID(ticket_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket = db.query(Ticket).filter(Ticket.id == ticket_uuid).first()
    if ticket is None:
        raise HTTPException(status_code=404, detail="Ticket not found")
    _require_ticket_scope(db, current_user, ticket)

    content, ext, content_type = await read_validated_upload(file)
    storage = get_storage()
    key = await run_in_threadpool(storage.save_bytes, content, ext, content_type, prefix=f"closures/{ticket_id}")
    url = await run_in_threadpool(storage.public_url, key)
    return {"closure_media_url": key, "url": url, "media_url": url, "key": key}


# ── Notifications ─────────────────────────────────────────

class NotificationView(NotificationOut):
    title: str = ""


@app.get("/api/notifications", response_model=List[NotificationView])
def list_notifications(db: Session = Depends(get_db), current_user: AuthUser = Depends(get_current_user)):
    citizen_id = current_user.id if current_user.role == "citizen" and current_user.id != "00000000-0000-0000-0000-000000000000" else None
    return notifications.list_notifications(db, citizen_id)


@app.patch("/api/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Mark a single notification read. Citizens may only mark
    their own notifications (the WHERE clause enforces this)."""
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can mark notifications read")
    if current_user.id == "00000000-0000-0000-0000-000000000000":
        raise HTTPException(status_code=401, detail="Authorization required")
    try:
        uuid.UUID(notification_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Notification not found or already read")
    ok = notifications.mark_read(db, current_user.id, notification_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Notification not found or already read")
    return {"status": "ok"}


@app.post("/api/notifications/mark-all-read")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Mark every unread notification for the current citizen read."""
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can mark notifications read")
    if current_user.id == "00000000-0000-0000-0000-000000000000":
        raise HTTPException(status_code=401, detail="Authorization required")
    n = notifications.mark_all_read(db, current_user.id)
    return {"status": "ok", "marked": n}


# ── Tickets CRUD ─────────────────────────────────────────

@app.get("/api/tickets")
def list_tickets(
    limit: Optional[int] = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    citizen_id = current_user.id if current_user.role == "citizen" and current_user.id != ANONYMOUS_USER_ID else None
    department = scope.own_department(db, current_user.id) if current_user.role == "dept_head" else None
    return tickets.list_tickets(db, citizen_id, department, limit, offset)


@app.get("/api/tickets/near", response_model=List[PublicTicketOut])
@limiter.limit("60/minute")
def find_nearby_tickets(
    request: Request,
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    radius_meters: float = Query(default=1000.0, ge=1, le=50000),
    db: Session = Depends(get_db),
):
    return tickets.find_nearby_tickets(db, latitude, longitude, radius_meters)


@app.get("/api/tickets/{ticket_id}", response_model=TicketOut)
def get_ticket(
    ticket_id: str,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return tickets.get_ticket(db, ticket_id, current_user.role, current_user.id)


@app.get("/api/tickets/{ticket_id}/trace")
def get_ticket_trace(
    ticket_id: str,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Return the persisted AI trace (per-agent reasoning) for a ticket.

    Requires the caller to be able to view the ticket itself: the
    ticket owner (citizen) or any staff role. The trace is the
    Phase 1 "AgentLogs / audit-trail persistence" deliverable; without
    this endpoint the data is write-only, which defeats the audit
    purpose.
    """
    # Re-use the ticket read authorization logic: a citizen who
    # cannot read the ticket must not be able to read its trace.
    tickets.get_ticket(db, ticket_id, current_user.role, current_user.id)
    return agent_logs.list_trace(db, ticket_id)


@app.post("/api/tickets", status_code=201, response_model=TicketOut)
@limiter.limit("20/minute")
def create_ticket(
    request: Request,
    body: CreateTicketRequest,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return tickets.create_ticket(db, current_user.role, current_user.id, body, background=background)


# ── Officer endpoints ────────────────────────────────────

@app.get("/api/officers/queue", response_model=List[TicketOut])
def officer_queue(
    limit: Optional[int] = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Officer access required")
    return tickets.officer_queue(db, current_user.role, current_user.id, limit, offset)


# ── Officer management ───────────────────────────────────

@app.get("/api/officers", response_model=List[OfficerOut])
def list_officers(db: Session = Depends(get_db), current_user: AuthUser = Depends(get_current_user)):
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Officer access required")
    department = scope.own_department(db, current_user.id) if current_user.role == "dept_head" else None
    return officers.list_officers(db, department)


@app.post("/api/officers", response_model=OfficerOut, status_code=201)
def create_officer(
    body: CreateOfficerRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return officers.create_officer(
        db, body.name, body.department, current_user.role, current_user.id,
        body.user_id, body.role, body.department_id,
    )


@app.patch("/api/officers/{officer_id}", response_model=OfficerOut)
def update_officer(
    officer_id: str,
    body: UpdateOfficerRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return officers.update_officer(
        db, officer_id, body.model_dump(), current_user.role, current_user.id
    )


@app.patch("/api/tickets/{ticket_id}/assign", response_model=TicketOut)
def assign_ticket(
    ticket_id: str,
    body: AssignTicketRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return officers.assign_ticket(db, ticket_id, body.officer_id, current_user.role, current_user.id)


@app.patch("/api/tickets/{ticket_id}/status", response_model=TicketOut)
def update_ticket_status(
    ticket_id: str,
    body: UpdateTicketStatusRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return tickets.update_ticket_status(db, ticket_id, body.status, current_user.role, current_user.id)


def _ticket_or_404(db: Session, ticket_id: str) -> Ticket:
    try:
        uuid.UUID(ticket_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


def _require_ticket_scope(db: Session, user: AuthUser, ticket: Ticket) -> None:
    """Officers act on their own tickets, department heads on their department's."""
    if user.role == "officer":
        if str(ticket.assigned_officer_id) != user.id:
            raise HTTPException(status_code=403, detail="This ticket is not assigned to you")
    elif user.role == "dept_head":
        if not scope.can_view_ticket(db, user.role, user.id, ticket):
            raise HTTPException(status_code=403, detail="This ticket belongs to another department")


def _repair_evidence(ticket: Ticket, submitted: str) -> str:
    """Check the closure evidence and return what to store."""
    value = (submitted or "").strip()
    if not value:
        raise HTTPException(status_code=400, detail="Add a photo of the finished repair.")
    key = evidence.media_key(value)
    if key is None:
        # A link to somewhere else is kept, but the server never opens it, so
        # the repair goes to a supervisor.
        if value.startswith(("http://", "https://")) and len(value) <= 500:
            return value
        raise HTTPException(status_code=400, detail="That is not a photo or a web link.")
    if key == evidence.media_key(ticket.original_media_url):
        raise HTTPException(status_code=400, detail="This is the photo from the report. Add a new one of the repair.")
    try:
        get_storage().read_bytes(key)
    except Exception:
        raise HTTPException(status_code=400, detail="That photo could not be found. Upload it again.")
    return key


# A plain function so FastAPI runs the slow repair check off the event loop.
@app.post("/api/tickets/{ticket_id}/resolve", response_model=TicketOut)
def resolve_ticket(
    ticket_id: str,
    body: ResolveTicketRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Officer access required")
    if runtime.verification_graph is None:
        raise HTTPException(status_code=503, detail="Agent graphs not loaded")

    ticket = _ticket_or_404(db, ticket_id)
    _require_ticket_scope(db, current_user, ticket)
    stored = _repair_evidence(ticket, body.closure_media_url)

    # Claim the transition so two submissions cannot both run the check.
    claimed = db.execute(
        text("""
            UPDATE tickets
            SET status = 'resolved', closure_media_url = :media, verification_status = NULL,
                resident_verdict = NULL,
                updated_at = now()
            WHERE id = :id AND (
                status IN ('reported', 'assigned', 'in_progress', 'needs_review')
                OR (status = 'resolved' AND (closure_media_url IS NULL
                    OR updated_at < now() - interval '10 minutes'))
            )
        """),
        {"media": stored, "id": ticket_id},
    ).rowcount
    db.commit()
    if not claimed:
        raise HTTPException(status_code=409, detail="This ticket is already closed or being checked.")
    db.refresh(ticket)

    result = pipeline.run_verification(
        ticket, stored, runtime.verification_graph, runtime.TicketState, db
    )
    cache.invalidate_analytics_sync()
    audit.record_audit(
        db,
        user_id=current_user.id,
        action="ticket.resolve",
        target_table="tickets",
        record_id=ticket_id,
        details={
            "status": result.get("status"),
            "verification_status": result.get("verification_status"),
        },
    )
    return result


class ReviewTicketRequest(BaseModel):
    decision: Literal["approve", "reopen"]
    note: Optional[str] = Field(default=None, max_length=500)


@app.post("/api/tickets/{ticket_id}/review", response_model=TicketOut)
def review_ticket(
    ticket_id: str,
    body: ReviewTicketRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """A supervisor settles a repair the check could not verify."""
    if current_user.role not in ("dept_head", "admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Department head access required")
    ticket = _ticket_or_404(db, ticket_id)
    _require_ticket_scope(db, current_user, ticket)

    approve = body.decision == "approve"
    note = (body.note or "").strip()
    reason = "A supervisor checked the repair and approved it." if approve else "A supervisor sent this back for more work."
    if note:
        reason = f"{reason} {note}"
    claimed = db.execute(
        text("""
            UPDATE tickets
            SET status = :status, verification_status = :verification,
                verification_reason = :reason, updated_at = now()
            WHERE id = :id AND status = 'needs_review'
        """),
        {
            "status": "verified" if approve else "in_progress",
            "verification": "verified" if approve else None,
            "reason": reason,
            "id": ticket_id,
        },
    ).rowcount
    db.commit()
    if not claimed:
        raise HTTPException(status_code=409, detail="This ticket is not waiting for review.")
    db.refresh(ticket)

    notifications.notify_status_change(db, ticket)
    if approve:
        scoring.reward_verified_report(db, ticket)
    cache.invalidate_analytics_sync()
    audit.record_audit(
        db,
        user_id=current_user.id,
        action="ticket.review",
        target_table="tickets",
        record_id=ticket_id,
        details={"decision": body.decision, "note": note},
    )
    return tickets.serialize_ticket(ticket)


class SpamRequest(BaseModel):
    is_spam: bool


@app.post("/api/tickets/{ticket_id}/spam", response_model=TicketOut)
def mark_spam(
    ticket_id: str,
    body: SpamRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """A supervisor confirms or clears the spam flag the triage may have set."""
    if current_user.role not in ("dept_head", "admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Department head access required")
    ticket = _ticket_or_404(db, ticket_id)
    _require_ticket_scope(db, current_user, ticket)
    ticket.is_spam = body.is_spam
    db.commit()
    db.refresh(ticket)
    if body.is_spam:
        scoring.penalise_spam_report(db, ticket)
    cache.invalidate_analytics_sync()
    audit.record_audit(
        db,
        user_id=current_user.id,
        action="ticket.spam",
        target_table="tickets",
        record_id=ticket_id,
        details={"is_spam": body.is_spam},
    )
    return tickets.serialize_ticket(ticket)


@app.post("/api/tickets/{ticket_id}/retry-triage", response_model=TicketOut)
@limiter.limit("10/minute")
def retry_triage(
    request: Request,
    ticket_id: str,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Restart a failed, waiting or cut-off triage. Owner or staff."""
    tickets.get_ticket(db, ticket_id, current_user.role, current_user.id)
    claimed = db.execute(
        text("""
            UPDATE tickets SET processing_state = 'pending', updated_at = now()
            WHERE id = :id AND (
                processing_state IN ('failed', 'pending')
                OR (processing_state = 'processing' AND updated_at < now() - :stale)
            )
        """),
        {"id": ticket_id, "stale": queue.STALE_AFTER},
    ).rowcount
    db.commit()
    if not claimed:
        raise HTTPException(status_code=409, detail="This report does not need to be sorted again.")
    audit.record_audit(
        db,
        user_id=current_user.id,
        action="ticket.retry_triage",
        target_table="tickets",
        record_id=ticket_id,
    )
    background.add_task(queue.enqueue_triage, ticket_id)
    return tickets.get_ticket(db, ticket_id, current_user.role, current_user.id)


# ── Analytics ────────────────────────────────────────────

# ── SSE pipeline ─────────────────────────────────────────

# How long one stream waits for triage before asking the browser to reconnect.
STREAM_SECONDS = 60


def _sse(payload: dict) -> str:
    return f"data: {_json.dumps(payload)}\n\n"


@app.get("/api/tickets/{ticket_id}/process")
async def process_ticket_sse(
    ticket_id: str,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Stream a ticket's agent trace as it is written. Owner or staff.

    Ends with 'Complete', with an error, or, if triage is still going after
    STREAM_SECONDS, with status 'waiting' so the browser reconnects.
    """
    await run_in_threadpool(tickets.get_ticket, db, ticket_id, current_user.role, current_user.id)

    # The reads run in a thread, so one open stream does not hold up everyone else.
    def read_state():
        with SessionLocal() as session:
            return session.query(Ticket.processing_state).filter(Ticket.id == ticket_id).scalar()

    def read_progress():
        with SessionLocal() as session:
            # Read the state before the rows, so a finished run is complete.
            ticket = session.query(Ticket).filter(Ticket.id == ticket_id).first()
            return ticket, agent_logs.list_trace(session, ticket_id) if ticket else []

    async def event_stream():
        yield ": open\n\n"
        if await run_in_threadpool(read_state) == "pending":
            await queue.enqueue_triage(ticket_id)

        sent: set[str] = set()
        loop = asyncio.get_running_loop()
        deadline = loop.time() + STREAM_SECONDS
        while True:
            ticket, trace = await run_in_threadpool(read_progress)
            if ticket is None:
                yield _sse({"agent": "Pipeline", "node": "END", "status": "error",
                            "reasoning": "This report no longer exists."})
                return
            for entry in trace:
                if entry["id"] not in sent:
                    sent.add(entry["id"])
                    yield _sse({
                        "id": entry["id"],
                        "agent": entry["agent"], "action": entry["action"],
                        "reasoning": entry["reasoning"], "node": entry["node"],
                        "status": "done",
                    })
            if ticket.processing_state == "completed":
                yield _sse({
                    "agent": "Pipeline", "action": "Complete", "node": "END", "status": "done",
                    "result": {
                        "category": ticket.category,
                        "severity": ticket.severity,
                        "priority_score": ticket.priority_score,
                        "status": ticket.status,
                    },
                })
                return
            if ticket.processing_state == "failed":
                yield _sse({"agent": "Pipeline", "action": "Failed", "node": "END", "status": "error",
                            "reasoning": "We could not finish sorting this report. It is saved; you can try again."})
                return
            if loop.time() >= deadline:
                yield _sse({"agent": "Pipeline", "action": "Still working", "node": "WAIT", "status": "waiting"})
                return
            await asyncio.sleep(0.5)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.delete("/api/tickets/{ticket_id}")
def delete_ticket(
    ticket_id: str,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    return tickets.delete_ticket(db, ticket_id, current_user.role, current_user.id)


@app.get("/api/me", response_model=MeResponse)
def get_me(db: Session = Depends(get_db), current_user: AuthUser = Depends(get_current_user)):
    department = officer_status = None
    if current_user.id != ANONYMOUS_USER_ID:
        officer = db.query(Officer).filter(Officer.id == uuid.UUID(current_user.id)).first()
        if officer:
            department = officer.department
            officer_status = "active" if officer.is_active else "inactive"
        else:
            request = officers.latest_staff_request(db, current_user.id)
            if request and request.status == "pending":
                department, officer_status = request.department, "pending"
    return {
        "id": current_user.id,
        "role": current_user.role,
        "email": current_user.email,
        "phone": current_user.phone,
        "name": current_user.name,
        "department": department,
        "officer_status": officer_status,
    }


# ── Account Linking ───────────────────────────────────────

class LinkPhoneRequest(BaseModel):
    phone: str
    code: Optional[str] = None  # leave out to have one sent

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, v: str) -> str:
        """Normalize to "+<country code><number>", the form WhatsApp uses."""
        v = re.sub(r"^whatsapp:|[\s\-()]", "", v.strip())
        if not re.fullmatch(r"\+?[1-9]\d{7,14}", v):
            raise ValueError("Enter the number with its country code, for example +91 98765 43210")
        return "+" + v.lstrip("+")


@app.post("/api/citizen/link-phone")
@limiter.limit("5/minute")
async def link_phone(
    request: Request,
    body: LinkPhoneRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Link a WhatsApp number to the current citizen account.

    Without a code, sends one to the number. With the code, links it and brings
    across the reports filed from that number.
    """
    if current_user.role != "citizen" or current_user.id == ANONYMOUS_USER_ID:
        raise HTTPException(status_code=403, detail="Only authenticated citizens can link phone numbers")

    citizen = db.query(Citizen).filter(Citizen.id == uuid.UUID(current_user.id)).first()
    if not citizen:
        raise HTTPException(status_code=404, detail="Citizen not found")
    if citizen.phone:
        raise HTTPException(status_code=400, detail="Phone number already linked to this account")
    if not body.code:
        return await phone_link.send_code(db, citizen.id, body.phone)
    return phone_link.confirm(db, citizen, body.phone, body.code.strip())


# ── Audit trail ─────────────────────────────────────────

@app.get("/api/audit", response_model=List[AuditOut])
def list_audit(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    action: Optional[str] = None,
    target_table: Optional[str] = None,
    user_id: Optional[uuid.UUID] = None,
    record_id: Optional[uuid.UUID] = None,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    if current_user.role not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Admin access required")
    return audit.list_audit(db, limit, offset, action, target_table, user_id, record_id)


# ── SLA configuration (Phase 4) ──────────────────────────────
# The citizen UI reads the per-category SLA map to render the
# "expected resolution by …" countdown on the ReportDetail page
# AND to show the promise on the report form before the citizen
# files. The PUT endpoint lets staff tune the values without a
# code deploy. The change is recorded in the audit log so a
# future review can answer "when did we promise 24h resolution
# for potholes?".

from app.schemas.sla import SLAResponse, SLAUpdateRequest
from app.services import sla as sla_service


@app.get("/api/sla", response_model=SLAResponse)
def get_sla(db: Session = Depends(get_db)):
    """Public — no auth. The map is non-sensitive; showing the
    promise publicly is the whole point of the feature.

    Returns the current per-category SLA minutes map plus the
    fallback used for categories the operator hasn't configured.
    """
    return SLAResponse(
        minutes_by_category=sla_service.get_sla_map(db),
        default_minutes=sla_service.DEFAULT_SLA_MINUTES,
    )


@app.put("/api/sla", response_model=SLAResponse)
def update_sla(
    body: SLAUpdateRequest,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Admins only. Updates the per-category SLA map.

    The audit log entry records the before/after so the
    change is reviewable.
    """
    if current_user.role not in MANAGER_ROLES:
        raise HTTPException(status_code=403, detail="Admin or super_admin role required")
    previous_map = sla_service.get_sla_map(db)
    # New times apply to reports filed or re-sorted from now on. Open tickets
    # keep the deadline the resident was already shown.
    updated_map = sla_service.upsert_sla_map(db, {**previous_map, **body.minutes_by_category})
    audit.record_audit(
        db,
        user_id=current_user.id,
        action="sla.update",
        target_table="system_settings",
        record_id=sla_service.SLA_KEY,
        details={
            "from": previous_map,
            "to": updated_map,
            "actor_role": current_user.role,
        },
    )
    return SLAResponse(
        minutes_by_category=updated_map,
        default_minutes=sla_service.DEFAULT_SLA_MINUTES,
    )
