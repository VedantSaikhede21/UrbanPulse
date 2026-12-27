"""Officer management and ticket-assignment domain logic.

Officer identity is the Supabase Auth user UUID (Officer.id), matching the
existing model and the officer-queue filtering in main.py. Assignment is
strictly staff-scoped and validated against real, active officer rows.
"""
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.scope import can_view_ticket, own_department
from app.db.models import Department, Officer, Ticket
from app.db.models_auth import StaffRequest
from app.services import audit, notifications
from app.services.tickets import invalidate_analytics, serialize_ticket

# Mirrors the CHECK constraint on officers.department.
DEPARTMENTS = ("Roads", "Water", "Sanitation", "Electrical")

VALID_OFFICER_ROLES = ("officer", "dept_head", "admin", "super_admin")
MANAGER_ROLES = ("admin", "super_admin")
# Back-compat alias — app.services.__init__ still re-exports STAFF_ROLES.
# Kept until the import path is updated to use VALID_OFFICER_ROLES.
STAFF_ROLES = VALID_OFFICER_ROLES


def serialize_officer(o: Officer) -> dict:
    return {
        "id": str(o.id),
        "name": o.name,
        "department": o.department,
        "department_id": str(o.department_id) if o.department_id else None,
        "role": o.role,
        "is_active": bool(o.is_active),
        "created_at": o.created_at.isoformat() if o.created_at else None,
    }


def list_officers(db: Session, department: Optional[str] = None) -> List[dict]:
    query = db.query(Officer)
    if department:
        query = query.filter(Officer.department == department)
    return [serialize_officer(o) for o in query.order_by(Officer.name.asc()).all()]


def _resolve_department(
    db: Session,
    department: Optional[str],
    department_id: Optional[str],
) -> Department:
    """Resolve either a department name (legacy) or a department_id (UUID)
    to a real Department row. Returns the Department instance; raises
    HTTPException(422) if neither resolves. Used by both create paths.
    """
    if department_id:
        try:
            dept_uuid = uuid.UUID(department_id)
        except (ValueError, TypeError):
            raise HTTPException(status_code=422, detail="department_id must be a valid UUID")
        dept = db.query(Department).filter(Department.id == dept_uuid).first()
        if not dept:
            raise HTTPException(status_code=422, detail=f"department_id {department_id} not found")
        if not dept.is_active:
            raise HTTPException(status_code=422, detail=f"department '{dept.name}' is inactive")
        return dept

    if not department or not department.strip():
        raise HTTPException(status_code=422, detail="department (name) or department_id is required")

    name = _valid_department(department)
    dept = db.query(Department).filter(Department.name == name).first()
    if not dept:
        dept = Department(name=name, code=name.lower(), is_active=True)
        db.add(dept)
        db.flush()
    return dept


def _valid_department(department: str) -> str:
    name = (department or "").strip()
    if name not in DEPARTMENTS:
        raise HTTPException(status_code=422, detail=f"department must be one of {', '.join(DEPARTMENTS)}")
    return name


def _check_role_grant(role: str, actor_role: str) -> None:
    if role not in VALID_OFFICER_ROLES:
        raise HTTPException(status_code=422, detail=f"role must be one of {', '.join(VALID_OFFICER_ROLES)}")
    if role == "super_admin" and actor_role != "super_admin":
        raise HTTPException(status_code=403, detail="Only super_admin can create super_admin officers")


def create_officer(
    db: Session,
    name: str,
    department: str,
    actor_role: str,
    actor_id: str,
    user_id: Optional[str] = None,
    role: str = "officer",
    department_id: Optional[str] = None,
) -> dict:
    if actor_role not in MANAGER_ROLES:
        raise HTTPException(status_code=403, detail="Admin or super_admin role required")
    if not name or not name.strip():
        raise HTTPException(status_code=422, detail="name is required")
    if not department and not department_id:
        raise HTTPException(status_code=422, detail="department (name) or department_id is required")
    _check_role_grant(role, actor_role)

    dept = _resolve_department(db, department, department_id)
    _valid_department(dept.name)

    officer_id = None
    if user_id:
        try:
            officer_id = uuid.UUID(user_id)
        except (ValueError, TypeError):
            raise HTTPException(status_code=422, detail="user_id must be a valid UUID")
        existing = db.query(Officer).filter(Officer.id == officer_id).first()
        if existing:
            raise HTTPException(status_code=409, detail="An officer with this user id already exists")
    else:
        officer_id = uuid.uuid4()

    officer = Officer(
        id=officer_id,
        name=name.strip()[:100],
        department=dept.name,  # legacy string kept in sync for back-compat reads
        department_id=dept.id,
        role=role,
        is_active=True,
    )
    db.add(officer)
    db.commit()
    db.refresh(officer)
    audit.record_audit(
        db,
        user_id=actor_id,
        action="officer.create",
        target_table="officers",
        record_id=str(officer.id),
        details={
            "name": officer.name,
            "department": officer.department,
            "department_id": str(officer.department_id),
            "role": officer.role,
        },
    )
    return serialize_officer(officer)


def update_officer(
    db: Session,
    officer_id: str,
    changes: dict,
    actor_role: str,
    actor_id: str,
) -> dict:
    """Change any of is_active, role, department and name."""
    if actor_role not in MANAGER_ROLES:
        raise HTTPException(status_code=403, detail="Admin or super_admin role required")
    try:
        officer_uuid = uuid.UUID(officer_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Officer not found")
    changes = {k: v for k, v in changes.items() if v is not None}
    if not changes:
        raise HTTPException(status_code=422, detail="Nothing to change")

    # Locked so two requests cannot each remove "the other" super_admin.
    supers = (
        db.query(Officer.id)
        .filter(Officer.role == "super_admin", Officer.is_active.is_(True))
        .order_by(Officer.id)
        .with_for_update()
        .all()
    )
    officer = db.query(Officer).filter(Officer.id == officer_uuid).first()
    if not officer:
        raise HTTPException(status_code=404, detail="Officer not found")
    if officer.role == "super_admin" and actor_role != "super_admin":
        raise HTTPException(status_code=403, detail="Only a super_admin can change a super_admin")
    if changes.get("is_active") is False and str(officer.id) == actor_id:
        raise HTTPException(status_code=409, detail="You cannot deactivate your own account")
    if "role" in changes:
        _check_role_grant(changes["role"], actor_role)
    losing_super = officer.role == "super_admin" and officer.is_active and (
        changes.get("is_active") is False or changes.get("role", "super_admin") != "super_admin"
    )
    if losing_super and [row.id for row in supers] == [officer.id]:
        raise HTTPException(status_code=409, detail="This is the only active super_admin. Add another first.")
    if "name" in changes:
        changes["name"] = changes["name"].strip()[:100]
        if not changes["name"]:
            raise HTTPException(status_code=422, detail="name is required")
    if "department" in changes:
        dept = _resolve_department(db, changes["department"], None)
        officer.department_id = dept.id
        changes["department"] = dept.name

    before = {k: getattr(officer, k) for k in changes}
    for key, value in changes.items():
        setattr(officer, key, value)
    db.commit()
    db.refresh(officer)
    audit.record_audit(
        db,
        user_id=actor_id,
        action="officer.update",
        target_table="officers",
        record_id=officer_id,
        details={"from": before, "to": changes},
    )
    return serialize_officer(officer)


def assign_ticket(db: Session, ticket_id: str, officer_id: str, role: str, actor_id: str) -> dict:
    if role not in ("dept_head", "admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Only a department head or admin can assign tickets")
    try:
        uuid.UUID(ticket_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Ticket not found")
    try:
        uuid.UUID(officer_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Officer not found")

    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).with_for_update().first()
    if not ticket or not can_view_ticket(db, role, actor_id, ticket):
        raise HTTPException(status_code=404, detail="Ticket not found")
    officer = db.query(Officer).filter(Officer.id == officer_id).first()
    if not officer:
        raise HTTPException(status_code=404, detail="Officer not found")
    if not officer.is_active:
        raise HTTPException(status_code=400, detail="Officer is inactive and cannot be assigned")
    if role == "dept_head" and officer.department != own_department(db, actor_id):
        raise HTTPException(status_code=403, detail="You can only assign officers in your own department")
    if ticket.status in ("resolved", "verified"):
        raise HTTPException(status_code=409, detail="This ticket is already closed. Reopen it before assigning.")

    newly_assigned = ticket.status == "reported"
    ticket.assigned_officer_id = officer.id
    department = db.query(Department).filter(Department.name == officer.department).first()
    ticket.department_id = officer.department_id or (department.id if department else None)
    if newly_assigned:
        ticket.status = "assigned"
    db.commit()
    db.refresh(ticket)
    audit.record_audit(
        db,
        user_id=actor_id,
        action="ticket.assign",
        target_table="tickets",
        record_id=ticket_id,
        details={"officer_id": officer_id, "officer_name": officer.name},
    )
    invalidate_analytics()
    if newly_assigned:
        notifications.notify_status_change(db, ticket)
    return serialize_ticket(ticket)


# ── Staff access requests ────────────────────────────────


def serialize_staff_request(r: StaffRequest) -> dict:
    return {
        "id": str(r.id),
        "user_id": str(r.user_id),
        "name": r.name,
        "email": r.email,
        "department": r.department,
        "reason": r.reason,
        "status": r.status,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "decided_at": r.decided_at.isoformat() if r.decided_at else None,
    }


def latest_staff_request(db: Session, user_id: str) -> Optional[StaffRequest]:
    return (
        db.query(StaffRequest)
        .filter(StaffRequest.user_id == uuid.UUID(user_id))
        .order_by(StaffRequest.created_at.desc())
        .first()
    )


def create_staff_request(
    db: Session, user_id: str, email: Optional[str], name: str, department: str, reason: Optional[str]
) -> dict:
    if db.query(Officer).filter(Officer.id == uuid.UUID(user_id)).first():
        raise HTTPException(status_code=409, detail="This account is already a staff account")
    name = name.strip()[:100]
    if not name:
        raise HTTPException(status_code=422, detail="Please enter your name")
    department = _valid_department(department)
    reason = (reason or "").strip() or None
    if reason and len(reason) > 1000:
        raise HTTPException(status_code=422, detail="Please keep the reason under 1000 characters")
    request = StaffRequest(
        user_id=uuid.UUID(user_id), name=name, email=email, department=department, reason=reason
    )
    db.add(request)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Your request is already waiting for approval")
    db.refresh(request)
    audit.record_audit(
        db, user_id=user_id, action="staff_request.create", target_table="staff_requests",
        record_id=str(request.id), details={"department": department},
    )
    return serialize_staff_request(request)


def list_staff_requests(db: Session, status: Optional[str], limit: Optional[int] = None, offset: int = 0) -> List[dict]:
    query = db.query(StaffRequest)
    if status:
        query = query.filter(StaffRequest.status == status)
    query = query.order_by(StaffRequest.created_at.desc(), StaffRequest.id).offset(offset)
    if limit:
        query = query.limit(limit)
    return [serialize_staff_request(r) for r in query.all()]


def decide_staff_request(
    db: Session,
    request_id: str,
    status: str,
    role: Optional[str],
    department: Optional[str],
    actor_role: str,
    actor_id: str,
) -> dict:
    try:
        uuid.UUID(request_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Request not found")
    request = db.query(StaffRequest).filter(StaffRequest.id == request_id).with_for_update().first()
    if not request:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status != "pending":
        raise HTTPException(status_code=409, detail=f"This request was already {request.status}")

    request.status = status
    request.decided_at = datetime.now(timezone.utc)
    request.decided_by = uuid.UUID(actor_id)
    if status == "approved":
        if db.query(Officer).filter(Officer.id == request.user_id).first():
            db.rollback()
            raise HTTPException(status_code=409, detail="This account is already a staff account")
        role = role or "officer"
        if department:
            request.department = _valid_department(department)
        # Commits the request and the officer row together.
        create_officer(
            db, request.name, request.department, actor_role, actor_id,
            user_id=str(request.user_id), role=role,
        )
    else:
        db.commit()
    db.refresh(request)
    audit.record_audit(
        db, user_id=actor_id, action=f"staff_request.{status}", target_table="staff_requests",
        record_id=request_id, details={"user_id": str(request.user_id), "role": role, "department": request.department},
    )
    return serialize_staff_request(request)
