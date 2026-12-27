"""WhatsApp webhook router for Twilio integration.

Handles incoming WhatsApp messages from citizens, processes them through
the AI triage pipeline, and sends confirmation replies.
"""

import re
from datetime import datetime, timedelta, timezone
from typing import Optional
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Form, Header, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session

import structlog

from app.config import settings
from app.db.session import get_db
from app.db.models import Citizen, Ticket, ProcessedMessage, SystemSetting
from app.services import audit, twilio_service, geocoding_service
from app.queue import enqueue_triage
from app.services.sla import compute_expected_resolution
from app.limiter import limiter

router = APIRouter(prefix="/api/whatsapp", tags=["whatsapp"])

logger = structlog.get_logger(__name__)

# ── status-check routing (Phase 4) ────────────────────────────
# A citizen can text "status", "track", or "where" (case-insensitive
# whole-word) to ask about their most recent report, or paste the
# 8-char ticket reference shown in the confirm message (e.g.
# "ABC12345"). Anything else falls through to the existing
# report-creation flow. Reused by _classify_incoming_body and tested
# in tests/test_whatsapp_status.py.
STATUS_CHECK_KEYWORDS = ("status", "track", "where")
_TICKET_REF_PATTERN = re.compile(r"^[A-F0-9]{6,12}$", re.IGNORECASE)


def _classify_incoming_body(body: str) -> str:
    """Return one of: "status_keyword", "ticket_ref", "report"."""
    cleaned = (body or "").strip()
    if not cleaned:
        return "report"
    first = cleaned.split(maxsplit=1)[0].lower().rstrip(",.;:!?")
    if first in STATUS_CHECK_KEYWORDS:
        return "status_keyword"
    if _TICKET_REF_PATTERN.match(cleaned):
        return "ticket_ref"
    return "report"


# ── report path helpers ───────────────────────────────────────

# First match wins, so "street light on the road" is not a road problem.
_CATEGORY_WORDS = (
    ("Streetlight & Electrical", r"street ?light|lamp|light|electric|wire|transformer"),
    ("Garbage & Sanitation", r"garbage|trash|waste|rubbish|dustbin|dump|litter|sewage|sewer|drain|toilet|dead (?:dog|animal)"),
    ("Water Leak", r"water|leak|pipe"),
    ("Signage & Hazards", r"sign|signal|manhole|hazard|fallen|tree"),
    ("Roads & Potholes", r"pot ?hole|road|footpath|pavement|crater|divider"),
)
_GREETING = re.compile(r"(?:hi+|hii+|hello|hey|help|start|menu|namaste|join [\w-]+)\W*", re.IGNORECASE)
_DRAFT_TTL = timedelta(hours=24)

HELP_REPLY = (
    "Hi, this is UrbanPulse for Navi Mumbai. To report a street problem, send a photo, "
    "a voice note or a few words about it, then share your location pin "
    "(tap 📎 → Location). Reply 'status' to check your latest report."
)


def _guess_category(text: str) -> str:
    for category, words in _CATEGORY_WORDS:
        if re.search(rf"\b(?:{words})", text, re.IGNORECASE):
            return category
    return "Uncategorized"


async def _reply(to: str, message: str) -> Response:
    """Send a message back. If our own sending is not possible, hand the text to
    Twilio in the response so the resident still gets an answer."""
    if await twilio_service.send_whatsapp_message(to, message):
        return Response(content="", media_type="application/xml")
    return Response(
        content=f"<Response><Message>{escape(message)}</Message></Response>",
        media_type="application/xml",
    )


# WhatsApp sends the photo, the words and the location pin as separate messages,
# so what arrived before the location is kept until it does.
def _draft_row(db: Session, phone: str) -> Optional[SystemSetting]:
    return db.query(SystemSetting).filter(SystemSetting.key == f"whatsapp_draft:{phone}").first()


def _load_draft(db: Session, phone: str) -> dict:
    row = _draft_row(db, phone)
    if not row:
        return {}
    saved_at = datetime.fromisoformat(row.value["at"])
    return row.value if datetime.now(timezone.utc) - saved_at < _DRAFT_TTL else {}


def _save_draft(db: Session, phone: str, draft: dict) -> None:
    value = {**draft, "at": datetime.now(timezone.utc).isoformat()}
    row = _draft_row(db, phone)
    if row:
        row.value = value
    else:
        db.add(SystemSetting(key=f"whatsapp_draft:{phone}", value=value))
    db.commit()


def _clear_draft(db: Session, phone: str) -> None:
    row = _draft_row(db, phone)
    if row:
        db.delete(row)
        db.commit()


async def _geocode_text(text: str) -> Optional[tuple]:
    """Find a place in a message: the whole text, else what follows "near" etc."""
    queries = [text]
    landmark = re.search(r".*\b(?:near|opposite|behind|outside|at)\s+(.{3,})", text, re.IGNORECASE | re.DOTALL)
    if landmark:
        queries.append(landmark.group(1))
    for query in queries:
        found = await geocoding_service.geocode(query)
        if found and geocoding_service.is_confident(found[2]):
            return found[0], found[1]
    return None


def _canonical_citizen(db: Session, citizen: Citizen) -> Citizen:
    """Follow the link left when a WhatsApp account is merged into a web one."""
    merged_into = getattr(citizen, "merged_into_id", None)
    if merged_into:
        return db.query(Citizen).filter(Citizen.id == merged_into).first() or citizen
    return citizen


def _format_status_reply(ticket: Ticket) -> str:
    """Build the human-readable status reply for a citizen's ticket.

    Mirrors the fields a citizen would see in the web ReportDetail
    view: reference, category, status, priority, officer (if
    assigned), and a one-line last-update timestamp.
    """
    ref = str(ticket.id)[:8].upper()
    lines = [f"📋 Report {ref}"]
    lines.append(f"Category: {ticket.category or 'Uncategorized'}")
    status_label = (ticket.status or "reported").replace("_", " ")
    if ticket.status == "needs_review":
        status_label = "waiting for a supervisor to check the repair"
    elif ticket.status == "verified":
        status_label = "✅ verified — resolved"
    lines.append(f"Status: {status_label}")
    priority_label = {3: "High", 2: "Medium", 1: "Low"}.get(
        ticket.priority_score or 0, "—"
    )
    lines.append(f"Priority: {priority_label}")
    if ticket.assigned_officer_id:
        lines.append(f"Officer: assigned")
    else:
        lines.append("Officer: not yet assigned")
    if ticket.priority_reason:
        reason = (ticket.priority_reason or "").strip()
        if reason:
            short = reason if len(reason) <= 80 else reason[:77] + "..."
            lines.append(f"Note: {short}")
    if ticket.updated_at:
        lines.append(f"Last update: {ticket.updated_at.strftime('%Y-%m-%d %H:%M UTC')}")
    return "\n".join(lines)


def _normalize_phone(from_number: str) -> str:
    """Extract clean phone number from WhatsApp format 'whatsapp:+15551234567'."""
    if from_number.startswith("whatsapp:"):
        return from_number[9:]  # Remove 'whatsapp:' prefix
    return from_number


def _get_or_create_citizen(db: Session, phone: str, name: Optional[str] = None, email: Optional[str] = None) -> Citizen:
    """Lookup citizen by phone, create if not exists. Also checks for email match to link accounts."""
    citizen = db.query(Citizen).filter(Citizen.phone == phone).first()
    if citizen:
        return _canonical_citizen(db, citizen)

    # If email provided, check if there's a web citizen with this email
    if email:
        web_citizen = db.query(Citizen).filter(
            Citizen.email == email,
            Citizen.merged_into_id.is_(None),
            Citizen.phone.is_(None)  # Web citizen without phone linked yet
        ).first()
        if web_citizen:
            # Link this phone to the web citizen
            web_citizen.phone = phone
            if name and web_citizen.name == "Citizen":
                web_citizen.name = name
            db.commit()
            db.refresh(web_citizen)
            return web_citizen

    # Create new citizen with phone as primary identifier
    if email and db.query(Citizen).filter(Citizen.email == email).first():
        email = None  # already someone's; a duplicate would fail the insert
    citizen = Citizen(
        phone=phone,
        email=email or f"{phone}@whatsapp.urbanpulse",  # Placeholder email for phone-only users
        name=name or f"Citizen {phone[-4:]}",
        reputation_score=100,
    )
    db.add(citizen)
    db.commit()
    db.refresh(citizen)
    return citizen


@router.post("/webhook")
@limiter.limit("30/minute")  # Rate limit: 30 requests per minute per IP
async def whatsapp_webhook(
    request: Request,
    # Twilio sends form data
    From: str = Form(...),
    Body: str = Form(default=""),
    NumMedia: str = Form(default="0"),
    Latitude: Optional[str] = Form(default=None),
    Longitude: Optional[str] = Form(default=None),
    # Media fields are dynamic (MediaUrl0, MediaContentType0, etc.)
    db: Session = Depends(get_db),
    x_twilio_signature: Optional[str] = Header(default=None),
):
    """
    Twilio WhatsApp webhook endpoint.

    Expected form fields:
    - From: "whatsapp:+15551234567"
    - Body: Text message content
    - NumMedia: Number of media items
    - MediaUrl{N}, MediaContentType{N}, MediaSid{N}: Media details
    - Latitude, Longitude: If location pin shared
    """
    # Collect all form data for signature validation
    form_data = await request.form()
    form_dict = dict(form_data)

    # Validate Twilio signature (security-critical)
    if not twilio_service.validate_signature(request, str(request.url), form_dict):
        raise HTTPException(status_code=403, detail="Invalid Twilio signature")

    # Idempotency: check MessageSid in database to prevent duplicate processing on Twilio retries
    message_sid = form_dict.get("MessageSid")
    if message_sid:
        existing = db.query(ProcessedMessage).filter(ProcessedMessage.message_sid == message_sid).first()
        if existing:
            logger.info("duplicate_webhook_ignored", message_sid=message_sid)
            return Response(content="", media_type="application/xml")
        # Record this MessageSid as processed
        db.add(ProcessedMessage(message_sid=message_sid))
        db.commit()

    # Parse webhook payload
    parsed = twilio_service.parse_webhook(form_dict)
    from_number = parsed["from_number"]
    body_text = parsed["body"]
    media_list = parsed["media"]
    location = parsed["location"]
    phone = _normalize_phone(from_number)

    # ── Phase 4: status-check branch ──────────────────────────
    # A citizen can text "status", "track", "where" or a ticket
    # reference to query the current state of their reports
    # without filing a new one. A message with a photo, a pin or a
    # long sentence ("where the road meets...") is a report.
    intent = _classify_incoming_body(body_text)
    if media_list or location or len(body_text.split()) > 5:
        intent = "report"
    if intent in ("status_keyword", "ticket_ref"):
        # Look up the citizen WITHOUT creating a row — status
        # queries from unknown numbers must never produce a
        # citizen record. The status path is read-only.
        citizen = db.query(Citizen).filter(Citizen.phone == phone).first()
        if citizen is None:
            return await _reply(
                from_number,
                "We couldn't find any reports for your number. "
                "Send the issue and your location to file a new one.",
            )
        citizen = _canonical_citizen(db, citizen)
        ticket: Optional[Ticket] = None
        if intent == "status_keyword":
            ticket = (
                db.query(Ticket)
                .filter(Ticket.citizen_id == citizen.id)
                .order_by(Ticket.created_at.desc())
                .first()
            )
        else:  # ticket_ref
            ref = body_text.upper()
            # The confirm message shows str(id)[:8] uppercased; the
            # column is a UUID so we filter by prefix on the cast.
            tickets_with_prefix = (
                db.query(Ticket)
                .filter(Ticket.citizen_id == citizen.id)
                .order_by(Ticket.created_at.desc())
                .limit(20)
                .all()
            )
            ticket = next(
                (t for t in tickets_with_prefix
                 if str(t.id).upper().startswith(ref)),
                None,
            )
        if ticket is None:
            return await _reply(
                from_number,
                "Report not found. Reply 'status' to check your "
                "most recent report, or send a new issue to file one.",
            )
        logger.info("whatsapp_status_check", phone=phone, intent=intent, ticket_id=str(ticket.id))
        return await _reply(from_number, _format_status_reply(ticket))
    # ── end status-check branch ───────────────────────────────

    draft = _load_draft(db, phone)
    if not draft and not media_list and not location and (not body_text or _GREETING.fullmatch(body_text)):
        return await _reply(from_number, HELP_REPLY)

    # Extract email from message body if present (for account linking)
    email = None
    email_match = re.search(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b', body_text)
    if email_match:
        email = email_match.group(0).lower()

    # Get or create citizen (need citizen for retry count)
    citizen = _get_or_create_citizen(db, phone, email=email)

    # Download and rehost media now: Twilio's links do not last. What comes
    # back is a storage key, which is what the ticket holds.
    photo_key = draft.get("photo")
    voice_key = draft.get("voice")
    media_failed = False
    for media in media_list:
        content_type = (media.get("content_type") or "").lower()
        kind = content_type.split("/")[0]
        key = await twilio_service.download_media(media["url"], content_type)
        if key is None:
            media_failed = True
        elif kind == "audio":
            voice_key = key
        else:
            photo_key = key

    texts = draft.get("texts", [])
    if body_text and body_text not in texts:
        texts = (texts + [body_text])[-5:]

    location_source = "gps"
    lat: Optional[float] = None
    lng: Optional[float] = None
    if location:
        lat, lng = location["latitude"], location["longitude"]
    elif draft.get("lat") is not None:
        lat, lng = draft["lat"], draft["lng"]
        location_source = draft.get("location_source", "gps")
    elif body_text:
        found = await _geocode_text(body_text)
        if found:
            (lat, lng), location_source = found, "geocoded"

    pending = {"texts": texts, "photo": photo_key, "voice": voice_key}
    lost_media = " We could not save the file you sent, so please send it again." if media_failed else ""

    if lat is None:
        _save_draft(db, phone, pending)
        if body_text and citizen.whatsapp_retry_count:
            citizen.whatsapp_retry_count = 0
            db.commit()
            return await _reply(
                from_number,
                "Sorry, we couldn't determine your location. Please share your location pin "
                "(tap 📎 → Location), or report on the UrbanPulse website with a map pin."
                + lost_media,
            )
        citizen.whatsapp_retry_count = 1
        db.commit()
        saved = " We have saved your photo." if photo_key else " We have saved your voice note." if voice_key else ""
        return await _reply(
            from_number,
            "We need your location to file this report. "
            "Please share your location pin (tap 📎 → Location → Send Current Location) "
            "or reply with a nearby landmark/address (e.g., 'near Vashi railway station')."
            + saved + lost_media,
        )

    if not (texts or photo_key or voice_key):
        _save_draft(db, phone, {**pending, "lat": lat, "lng": lng, "location_source": location_source})
        return await _reply(
            from_number,
            "Got your location. Now tell us what is wrong: send a photo, a voice note or a few words."
            + lost_media,
        )

    # Clear retry state on success (reset counter)
    citizen.whatsapp_retry_count = 0
    db.commit()

    description = "\n".join(texts) or "WhatsApp report without description"
    category = _guess_category(description)
    ticket = Ticket(
        citizen_id=citizen.id,
        latitude=lat,
        longitude=lng,
        category=category,  # keyword guess; the pipeline may improve on it
        severity="medium",  # Default - pipeline will classify
        description=description[:2000],
        original_media_url=photo_key,
        voice_note_url=voice_key,
        status="reported",
        priority_score=1,
        location_source=location_source,
        expected_resolution_at=compute_expected_resolution(category, datetime.now(timezone.utc), db),
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    _clear_draft(db, phone)

    # Audit log
    audit.record_audit(
        db,
        user_id=str(citizen.id),
        action="ticket.create",
        target_table="tickets",
        record_id=str(ticket.id),
        details={
            "category": ticket.category,
            "severity": ticket.severity,
            "status": ticket.status,
            "source": "whatsapp",
            "location_source": location_source,
            "phone": phone,
        },
    )
    try:
        from app.services import cache
        cache.invalidate_analytics_sync()
    except Exception:
        pass

    # Triage runs in the background; the reply does not wait for it.
    enqueued = False
    try:
        enqueued = await enqueue_triage(str(ticket.id))
    except Exception as e:
        # Defensive: enqueue_triage is supposed to swallow its
        # own errors, but a bug there must never 500 the
        # Twilio webhook.
        logger.error("whatsapp_enqueue_failed", ticket_id=str(ticket.id), error=str(e))

    ticket_ref = str(ticket.id)[:8].upper()
    attached = " and ".join(n for n, k in (("photo", photo_key), ("voice note", voice_key)) if k)
    confirm_msg = f"✅ Report received! Reference: {ticket_ref}\n"
    if category != "Uncategorized":
        confirm_msg += f"Type: {category}\n"
    if attached:
        confirm_msg += f"Your {attached} is attached.\n"
    confirm_msg += (
        "Our team will review and assign an officer shortly."
        if enqueued else "Our team will review and categorize this shortly."
    )
    confirm_msg += " Reply 'status' any time to check on it." + lost_media

    return await _reply(from_number, confirm_msg)


@router.get("/health")
def whatsapp_health():
    """Health check for WhatsApp integration."""
    return {
        "configured": settings.twilio_configured,
        "account_sid_prefix": settings.TWILIO_ACCOUNT_SID[:8] if settings.TWILIO_ACCOUNT_SID else None,
    }