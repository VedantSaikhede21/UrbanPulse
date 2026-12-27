"""Resident reputation, counted once per ticket and reason.

Reputation (starts at 100, kept between 0 and 200; below 50 a resident's new
reports are flagged for review):
  +2   one of their reports is repaired and verified
  -20  staff mark one of their reports as spam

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
