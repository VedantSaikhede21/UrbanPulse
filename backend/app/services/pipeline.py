import uuid

import structlog
from sqlalchemy.orm import Session

from app.db.models import Ticket
from app.services import agent_logs, notifications, scoring
from app.services.tickets import serialize_ticket

logger = structlog.get_logger(__name__)


def run_verification(
    ticket: Ticket,
    closure_media_url: str,
    graph,
    TicketState,
    db: Session,
) -> dict:
    ticket.closure_media_url = closure_media_url
    ticket.status = "resolved"
    ticket.verification_status = None
    ticket.verification_reason = None
    db.commit()

    state = TicketState(
        ticket_id=str(ticket.id),
        citizen_text=ticket.description or "",
        original_media_url=ticket.original_media_url,
        closure_media_url=closure_media_url,
        category=ticket.category,
        severity=ticket.severity,
        latitude=ticket.latitude,
        longitude=ticket.longitude,
        status="resolved",
    )

    final: Dict[str, Any] = {}
    seen_logs = 0
    try:
        for step in graph.stream(state):
            for node_name, output in step.items():
                final.update(output)
                logs = output.get("trace_logs", [])
                new_logs = [{**e, "node": node_name} for e in logs[seen_logs:]]
                seen_logs = len(logs)
                if new_logs:
                    agent_logs.record_trace_entries(db, str(ticket.id), new_logs)
    except Exception as e:
        logger.warning("verification_failed", ticket_id=str(ticket.id), error=str(e))
        db.rollback()

    ticket.verification_status = final.get("verification_status") or "needs_review"
    ticket.verification_reason = final.get("verification_reason") or (
        "The repair check could not run. A supervisor needs to check this repair."
    )
    ticket.status = final.get("status") or "needs_review"
    db.commit()
    db.refresh(ticket)
    notifications.notify_status_change(db, ticket)
    if ticket.status == "verified":
        scoring.reward_verified_report(db, ticket)
    return serialize_ticket(ticket)


def _initial_state(ticket: Ticket, TicketState):
    return TicketState(
        ticket_id=str(ticket.id),
        citizen_id=str(ticket.citizen_id) if ticket.citizen_id else None,
        citizen_text=ticket.description or "",
        original_media_url=ticket.original_media_url,
        voice_note_url=ticket.voice_note_url,
        latitude=ticket.latitude,
        longitude=ticket.longitude,
        category=ticket.category,
        severity=ticket.severity,
        original_category=ticket.category,
        created_at=getattr(ticket, "created_at", None),
        expected_resolution_at=getattr(ticket, "expected_resolution_at", None),
    )


def _apply_triage(ticket: Ticket, final: dict, db: Session) -> None:
    """Write the graph's decisions to the ticket and tell the resident."""
    # Staff may have acted while the agents ran; their choice wins.
    db.refresh(ticket)
    before = ticket.status
    ticket.category = final.get("category") or ticket.category
    ticket.severity = final.get("severity") or ticket.severity
    ticket.is_spam = final.get("is_spam", False)
    ticket.is_duplicate = final.get("is_duplicate", False)
    dup_id = final.get("duplicate_of_id")
    ticket.duplicate_of_id = uuid.UUID(dup_id) if dup_id else None
    score = final.get("priority_score") or ticket.priority_score
    if getattr(ticket, "escalated_at", None):
        score = max(score, ticket.priority_score)
    ticket.priority_score = score
    ticket.priority_reason = final.get("priority_reason")
    if final.get("expected_resolution_at"):
        ticket.expected_resolution_at = final["expected_resolution_at"]
    if before in ("reported", "assigned") and not ticket.assigned_officer_id:
        if final.get("assigned_officer_id"):
            ticket.assigned_officer_id = uuid.UUID(final["assigned_officer_id"])
        if final.get("assigned_department_id"):
            ticket.department_id = uuid.UUID(final["assigned_department_id"])
        ticket.status = final.get("status") or before
    db.commit()
    if ticket.status != before:
        notifications.notify_status_change(db, ticket)


def run_triage_sync(
    ticket: Ticket,
    graph,
    TicketState,
    db: Session,
) -> dict:
    """
    Run the 8-agent triage graph synchronously (no SSE streaming).
    Used for WhatsApp ingestion where we need the final result immediately.
    """
    state = _initial_state(ticket, TicketState)

    final_state_dict = state.model_dump()

    try:
        seen_logs = 0
        # Run graph synchronously
        for step in graph.stream(state):
            for node_name, node_output in step.items():
                if isinstance(node_output, dict):
                    final_state_dict.update(node_output)
                logs = node_output.get("trace_logs", []) if isinstance(node_output, dict) else []
                new_logs = logs[seen_logs:]
                seen_logs = len(logs)
                if new_logs:
                    annotated = [
                        {**entry, "node": entry.get("node") or node_name}
                        for entry in new_logs
                    ]
                    agent_logs.record_trace_entries(db, str(ticket.id), annotated)

        _apply_triage(ticket, final_state_dict, db)

        return {
            "success": True,
            "category": final_state_dict.get("category"),
            "severity": final_state_dict.get("severity"),
            "priority_score": final_state_dict.get("priority_score"),
            "assigned_department": final_state_dict.get("assigned_department"),
            "assigned_department_id": final_state_dict.get("assigned_department_id"),
            "assigned_officer_id": final_state_dict.get("assigned_officer_id"),
            "status": final_state_dict.get("status"),
            "is_duplicate": final_state_dict.get("is_duplicate"),
            "is_spam": final_state_dict.get("is_spam"),
            "trace_logs": final_state_dict.get("trace_logs", []),
        }

    except Exception as e:
        db.rollback()
        return {
            "success": False,
            "error": str(e),
        }