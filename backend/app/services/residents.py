"""What a resident can do after a report is sent, and how staff answer.

Answer "is it really fixed?", join someone else's report, write to the staff,
and, for staff, correct a report that was sorted wrongly.
"""
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth.deps import AuthUser
from app.auth.scope import can_view_ticket
from app.city import WARDS
from app.db.models import Department, Ticket, TicketMessage, TicketSupport
from app.services import audit, notifications, ward_health
from app.services.routing import CATEGORIES, get_routing_map, least_busy_officer
from app.services.sla import compute_expected_resolution
from app.services.tickets import invalidate_analytics, serialize_public_ticket, serialize_ticket

CLOSED = ("resolved", "verified")
MANAGERS = ("dept_head", "admin", "super_admin")
#: After this many "no" answers a supervisor looks before more work is sent out.
SUPERVISOR_AFTER = 2
#: This many residents on one report raise its priority once.
CROWD = 3


def _find(db: Session, ticket_id: str, lock: bool = False) -> Ticket:
    try:
        query = db.query(Ticket).filter(Ticket.id == uuid.UUID(ticket_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket = (query.with_for_update() if lock else query).first()
    if ticket is None:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


def _find_visible(db: Session, ticket_id: str, user: AuthUser, lock: bool = False) -> Ticket:
    ticket = _find(db, ticket_id, lock)
    if not can_view_ticket(db, user.role, user.id, ticket):
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


def _find_public(db: Session, ticket_id: str, lock: bool = False) -> Ticket:
    """Only what the public map shows; anything else does not exist for a visitor."""
    ticket = _find(db, ticket_id, lock)
    if ticket.is_spam or ticket.is_duplicate:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


# ── Is it really fixed? ──────────────────────────────────

def answer_repair(db: Session, ticket_id: str, user: AuthUser, fixed: bool, note: str) -> dict:
    """The reporter has the last word on a repair. "No" puts it back to work."""
    ticket = _find(db, ticket_id, lock=True)
    if user.role != "citizen" or str(ticket.citizen_id) != user.id:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.status not in ("verified", "needs_review"):
        raise HTTPException(status_code=409, detail="There is no finished repair to answer for yet.")
    if ticket.resident_verdict:
        raise HTTPException(status_code=409, detail="You have already answered for this repair.")

    ticket.resident_verdict = "fixed" if fixed else "not_fixed"
    if fixed:
        ticket.status = "verified"
        ticket.verification_status = "verified"
        ticket.verification_reason = "The resident who reported it says it is fixed."
    else:
        reason = "The resident says it is not fixed."
        if note:
            reason = f"{reason} {note}"
        ticket.reopened_count = (ticket.reopened_count or 0) + 1
        ticket.verification_reason = reason
        ticket.priority_score = min(3, (ticket.priority_score or 1) + 1)
        ticket.expected_resolution_at = compute_expected_resolution(
            ticket.category, datetime.now(timezone.utc), db
        )
        ticket.escalated_at = None
        if ticket.reopened_count > SUPERVISOR_AFTER:
            ticket.status = ticket.verification_status = "needs_review"
        else:
            ticket.status = "in_progress" if ticket.assigned_officer_id else "reported"
            ticket.verification_status = None
    db.commit()
    db.refresh(ticket)
    audit.record_audit(
        db, user_id=user.id, action="ticket.resident_answer", target_table="tickets",
        record_id=ticket_id, details={"fixed": fixed, "note": note, "status": ticket.status},
    )
    invalidate_analytics()
    if not fixed:
        notifications.tell(
            db, ticket.citizen_id, ticket.id, f"{ticket.category} · reopened",
            "Thank you for telling us. The report is open again with a new deadline.",
        )
    return serialize_ticket(ticket)


# ── Me too ───────────────────────────────────────────────

def join(db: Session, ticket_id: str, user: AuthUser) -> dict:
    if user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only residents can join a report")
    ticket = _find_public(db, ticket_id, lock=True)
    if str(ticket.citizen_id) == user.id:
        raise HTTPException(status_code=409, detail="This is your own report.")
    if ticket.status in CLOSED:
        raise HTTPException(status_code=409, detail="This problem is already marked as fixed.")
    added = db.execute(
        insert(TicketSupport).values(ticket_id=ticket.id, citizen_id=uuid.UUID(user.id)).on_conflict_do_nothing()
    ).rowcount
    count = db.query(TicketSupport).filter(TicketSupport.ticket_id == ticket.id).count()
    raised = bool(added) and count == CROWD and (ticket.priority_score or 1) < 3
    if raised:
        ticket.priority_score = (ticket.priority_score or 1) + 1
        ticket.priority_reason = f"Raised because {count} other residents have the same problem."
    db.commit()
    if added:
        audit.record_audit(
            db, user_id=user.id, action="ticket.join", target_table="tickets",
            record_id=ticket_id, details={"count": count, "priority_raised": raised},
        )
    return serialize_public_ticket(ticket)


def leave(db: Session, ticket_id: str, user: AuthUser) -> dict:
    ticket = _find(db, ticket_id)
    db.query(TicketSupport).filter(
        TicketSupport.ticket_id == ticket.id, TicketSupport.citizen_id == uuid.UUID(user.id)
    ).delete()
    db.commit()
    return serialize_public_ticket(ticket)


def joined(db: Session, user: AuthUser) -> list[dict]:
    rows = (
        db.query(Ticket)
        .join(TicketSupport, TicketSupport.ticket_id == Ticket.id)
        .filter(TicketSupport.citizen_id == uuid.UUID(user.id))
        .order_by(TicketSupport.created_at.desc())
        .all()
    )
    return [serialize_public_ticket(t) for t in rows]


# ── Messages ─────────────────────────────────────────────

def _serialize_message(m: TicketMessage, user: AuthUser) -> dict:
    return {
        "id": str(m.id),
        "from_staff": m.from_staff,
        "mine": str(m.author_id) == user.id,
        "body": m.body,
        "created_at": m.created_at.isoformat(),
    }


def list_messages(db: Session, ticket_id: str, user: AuthUser) -> list[dict]:
    ticket = _find_visible(db, ticket_id, user)
    rows = (
        db.query(TicketMessage)
        .filter(TicketMessage.ticket_id == ticket.id)
        .order_by(TicketMessage.created_at, TicketMessage.id)
        .all()
    )
    return [_serialize_message(m, user) for m in rows]


def send_message(db: Session, ticket_id: str, user: AuthUser, body: str) -> dict:
    ticket = _find_visible(db, ticket_id, user)
    from_staff = user.role != "citizen"
    if user.role == "officer" and str(ticket.assigned_officer_id) != user.id:
        raise HTTPException(status_code=403, detail="This ticket is not assigned to you")
    message = TicketMessage(ticket_id=ticket.id, author_id=uuid.UUID(user.id), from_staff=from_staff, body=body)
    db.add(message)
    db.commit()
    db.refresh(message)
    if from_staff and ticket.citizen_id:
        short = body if len(body) <= 140 else body[:139].rstrip() + "…"
        notifications.tell(db, ticket.citizen_id, ticket.id, f"{ticket.category} · message", f"The team wrote: {short}")
    return _serialize_message(message, user)


# ── Correcting a wrong sort ──────────────────────────────

def correct_category(db: Session, ticket_id: str, user: AuthUser, category: str, reason: str) -> dict:
    """Staff change the type of a report; the right department gets it at once."""
    if user.role not in ("officer", *MANAGERS):
        raise HTTPException(status_code=403, detail="Officer access required")
    if category not in CATEGORIES:
        raise HTTPException(status_code=422, detail=f"Please choose one of these categories: {', '.join(CATEGORIES)}.")
    ticket = _find_visible(db, ticket_id, user, lock=True)
    if user.role == "officer" and str(ticket.assigned_officer_id) != user.id:
        raise HTTPException(status_code=403, detail="This ticket is not assigned to you")
    if ticket.status not in ("reported", "assigned", "in_progress"):
        raise HTTPException(status_code=409, detail="The type can only change while the report is open.")
    if ticket.processing_state == "processing":
        raise HTTPException(status_code=409, detail="This report is still being sorted. Try again in a moment.")
    previous = ticket.category
    if category == previous:
        raise HTTPException(status_code=409, detail="The report already has this type.")

    name = get_routing_map(db)[category]
    department = db.query(Department).filter(Department.name == name, Department.is_active.is_(True)).first()
    ticket.category = category
    ticket.expected_resolution_at = compute_expected_resolution(category, ticket.created_at, db)
    moved = department is not None and department.id != ticket.department_id
    if moved:
        ticket.department_id = department.id
        officer = least_busy_officer(db, department.id)
        ticket.assigned_officer_id = officer.id if officer else None
        ticket.status = "assigned" if officer else "reported"
    db.commit()
    db.refresh(ticket)
    audit.record_audit(
        db, user_id=user.id, action="ticket.correct", target_table="tickets", record_id=ticket_id,
        details={"from": previous, "to": category, "reason": reason, "department": name},
    )
    invalidate_analytics()
    if ticket.citizen_id:
        notifications.tell(
            db, ticket.citizen_id, ticket.id, f"{category} · corrected",
            f"We changed the type from {previous} to {category}. The {name} team has it now.",
        )
    return serialize_ticket(ticket)


# ── The page anyone can open ─────────────────────────────

def public_report(db: Session, ticket_id: str) -> dict:
    ticket = _find_public(db, ticket_id)
    area = ward_health.ward_name(db, ticket.latitude, ticket.longitude)
    ward = next((w for w in WARDS if w.name == area), None)
    return {
        **serialize_public_ticket(ticket),
        "area": area,
        "civic_body": ward.civic_body if ward else None,
        "helplines": list(ward.helplines) if ward else [],
        "escalated": ticket.escalated_at is not None,
        "resident_verdict": ticket.resident_verdict,
        "reopened_count": ticket.reopened_count or 0,
        "updated_at": ticket.updated_at.isoformat() if ticket.updated_at else None,
    }
