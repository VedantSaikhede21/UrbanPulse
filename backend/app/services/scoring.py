"""Resident reputation and ward health score, each counted once per ticket.

Reputation (starts at 100, kept between 0 and 200; below 50 a resident's new
reports are flagged for review):
  +2   one of their reports is repaired and verified
  -20  staff mark one of their reports as spam

Ward health (0 to 100): a report lowers its ward's score once, by severity,
and a verified repair gives the same amount back once.

The audit log records what has already been counted, so retries, re-checks
and repeated clicks change nothing.
"""
import uuid
from typing import Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.models import AuditLog, Ticket
from app.services import audit

REPUTATION_VERIFIED = 2
REPUTATION_SPAM = -20
SEVERITY_UHS_PENALTY = {"low": 1.0, "medium": 2.0, "high": 3.5}

_PENALTY = "ward.health_lowered"
_RESTORE = "ward.health_restored"


def _counted(db: Session, ticket_id, action: str) -> Optional[AuditLog]:
    return (
        db.query(AuditLog)
        .filter(AuditLog.record_id == uuid.UUID(str(ticket_id)), AuditLog.action == action)
        .first()
    )


def _move_reputation(db: Session, ticket: Ticket, delta: int, action: str) -> bool:
    if ticket.citizen_id is None or _counted(db, ticket.id, action):
        return False
    db.execute(
        text(
            "UPDATE citizens SET reputation_score = "
            "LEAST(200, GREATEST(0, COALESCE(reputation_score, 100) + :d)) WHERE id = :id"
        ),
        {"d": delta, "id": ticket.citizen_id},
    )
    db.commit()
    audit.record_audit(db, None, action, "tickets", str(ticket.id), {"delta": delta})
    return True


def reward_verified_report(db: Session, ticket: Ticket) -> bool:
    return _move_reputation(db, ticket, REPUTATION_VERIFIED, "reputation.verified_report")


def penalise_spam_report(db: Session, ticket: Ticket) -> bool:
    """Call after staff mark a report as spam."""
    return _move_reputation(db, ticket, REPUTATION_SPAM, "reputation.spam_report")


def move_ward_health(
    db: Session, ticket_id, latitude, longitude, severity: Optional[str], restore: bool
) -> str:
    """Lower (or give back) the ward's score for one ticket. Returns what happened."""
    if latitude is None or longitude is None:
        return "Ward score unchanged — the report has no location."
    ward = db.execute(
        text("""
            SELECT id, name, uhs_score FROM wards
            WHERE ST_Contains(boundary::geometry, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326))
            LIMIT 1
        """),
        {"lng": longitude, "lat": latitude},
    ).fetchone()
    if not ward:
        return "Ward score unchanged — the location is not inside a ward."

    ward_id, name, current = ward[0], ward[1], float(ward[2])
    action = _RESTORE if restore else _PENALTY
    if _counted(db, ticket_id, action):
        return f"{name}: ward score unchanged — this report was already counted."

    amount = SEVERITY_UHS_PENALTY.get(severity or "medium", 2.0)
    if restore:
        lowered = _counted(db, ticket_id, _PENALTY)
        if lowered:
            amount = -float(lowered.details["delta"])
        delta = amount
    else:
        delta = -amount

    new = db.execute(
        text(
            "UPDATE wards SET uhs_score = LEAST(100, GREATEST(0, uhs_score + :d)) "
            "WHERE id = :id RETURNING uhs_score"
        ),
        {"d": delta, "id": ward_id},
    ).scalar()
    db.commit()
    audit.record_audit(db, None, action, "tickets", str(ticket_id), {"ward_id": ward_id, "delta": delta})
    return f"{name}: ward score {current:.1f} → {float(new):.1f} ({delta:+.1f})."
