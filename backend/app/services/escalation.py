"""The overdue sweep. Safe to run from several processes at once."""
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.models import Ticket
from app.services import agent_logs, audit, cache, notifications
from app.services.sla import compute_expected_resolution


def _fill_missing_deadlines(db: Session) -> None:
    """Tickets filed without a deadline (WhatsApp) get one from the SLA rules."""
    rows = (
        db.query(Ticket)
        .filter(Ticket.expected_resolution_at.is_(None),
                Ticket.status.notin_(["resolved", "verified"]))
        .all()
    )
    for ticket in rows:
        ticket.expected_resolution_at = compute_expected_resolution(
            ticket.category, ticket.created_at, db
        )
    db.commit()


def escalate_overdue(db: Session) -> list[str]:
    """Escalate every open ticket past its deadline, once each."""
    # One statement: a second sweeper waits on the row and then no longer
    # matches escalated_at IS NULL.
    rows = db.execute(
        text("""
            UPDATE tickets
            SET escalated_at = now(),
                priority_score = LEAST(COALESCE(priority_score, 1) + 1, 3),
                updated_at = now()
            WHERE escalated_at IS NULL
              AND status NOT IN ('resolved', 'verified')
              AND expected_resolution_at < now()
            RETURNING id, priority_score
        """)
    ).fetchall()
    db.commit()

    for ticket_id, priority in rows:
        ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if ticket is None:
            continue
        audit.record_audit(
            db, None, "ticket.escalate", "tickets", str(ticket_id), {"priority_score": priority}
        )
        agent_logs.record_trace_entries(db, ticket_id, [{
            "agent": "Escalation Agent",
            "node": "escalation_sweep",
            "action": "Escalated: past the deadline",
            "reasoning": f"Still open after its deadline. Priority is now {priority}.",
        }])
        notifications.notify_status_change(db, ticket, "escalated")
    if rows:
        cache.invalidate_analytics_sync()
    return [str(r[0]) for r in rows]


def release_stuck_checks(db: Session) -> None:
    """A repair check cut off by a restart must not leave 'resolved' for ever."""
    rows = db.execute(
        text("""
            UPDATE tickets
            SET status = 'needs_review', verification_status = 'needs_review',
                verification_reason = 'The repair check did not finish. A supervisor needs to check this repair.',
                updated_at = now()
            WHERE status = 'resolved' AND closure_media_url IS NOT NULL
              AND verification_status IS NULL AND updated_at < now() - interval '10 minutes'
            RETURNING id
        """)
    ).fetchall()
    db.commit()
    for (ticket_id,) in rows:
        ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
        if ticket is not None:
            notifications.notify_status_change(db, ticket)


def sweep(db: Session) -> None:
    _fill_missing_deadlines(db)
    release_stuck_checks(db)
    escalate_overdue(db)
