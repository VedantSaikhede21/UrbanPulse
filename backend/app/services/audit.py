"""Audit trail for ticket/platform lifecycle actions.

The AuditLog table exists in the baseline migration but was never written.
Every action here is best-effort: a failing audit insert must never take
down the primary operation it describes, so failures are logged and
swallowed.
"""
import uuid
from typing import List, Optional

import structlog
from sqlalchemy.orm import Session

from app.db.models import AuditLog

logger = structlog.get_logger(__name__)


def record_audit(
    db: Session,
    user_id: Optional[str],
    action: str,
    target_table: str,
    record_id: Optional[str] = None,
    details: Optional[dict] = None,
) -> None:
    # record_id is a UUID column; a named record (a settings key) goes in details
    # instead of making the whole insert fail.
    if record_id is not None:
        try:
            uuid.UUID(str(record_id))
        except ValueError:
            details = {**(details or {}), "record_key": record_id}
            record_id = None
    try:
        db.add(
            AuditLog(
                user_id=user_id,
                action=action,
                target_table=target_table,
                record_id=record_id,
                details=details,
            )
        )
        db.commit()
    except Exception as e:
        db.rollback()
        logger.warning("audit_record_failed", action=action, error=str(e))


def list_audit(
    db: Session,
    limit: int = 100,
    offset: int = 0,
    action: Optional[str] = None,
    target_table: Optional[str] = None,
    user_id: Optional[uuid.UUID] = None,
    record_id: Optional[uuid.UUID] = None,
) -> List[dict]:
    query = db.query(AuditLog)
    for column, value in (
        (AuditLog.action, action),
        (AuditLog.target_table, target_table),
        (AuditLog.user_id, user_id),
        (AuditLog.record_id, record_id),
    ):
        if value is not None:
            query = query.filter(column == value)
    rows = (
        query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(max(offset, 0))
        .limit(min(max(limit, 1), 500))
        .all()
    )
    return [
        {
            "id": row.id,
            "user_id": str(row.user_id) if row.user_id else None,
            "action": row.action,
            "target_table": row.target_table,
            "record_id": str(row.record_id) if row.record_id else None,
            "details": row.details,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]
