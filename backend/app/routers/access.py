"""Staff access requests and category routing."""
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.auth.deps import AuthUser, get_current_user
from app.auth.scope import ANONYMOUS_USER_ID
from app.db.session import get_db
from app.limiter import limiter
from app.schemas.access import (
    RoutingOut,
    RoutingUpdate,
    StaffRequestCreate,
    StaffRequestDecision,
    StaffRequestOut,
)
from app.services import audit, officers, routing

router = APIRouter(prefix="/api", tags=["access"])


def _require_manager(user: AuthUser) -> None:
    if user.role not in officers.MANAGER_ROLES:
        raise HTTPException(status_code=403, detail="Admin or super_admin role required")


@router.post("/staff-requests", status_code=201, response_model=StaffRequestOut)
@limiter.limit("5/minute")
def create_staff_request(
    request: Request,
    body: StaffRequestCreate,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    if current_user.id == ANONYMOUS_USER_ID:
        raise HTTPException(status_code=403, detail="Sign in to ask for staff access")
    return officers.create_staff_request(
        db, current_user.id, current_user.email, body.name, body.department, body.reason
    )


@router.get("/staff-requests/mine", response_model=Optional[StaffRequestOut])
def my_staff_request(db: Session = Depends(get_db), current_user: AuthUser = Depends(get_current_user)):
    latest = officers.latest_staff_request(db, current_user.id)
    return officers.serialize_staff_request(latest) if latest else None


@router.get("/staff-requests", response_model=List[StaffRequestOut])
def list_staff_requests(
    status: Optional[Literal["pending", "approved", "rejected"]] = None,
    limit: Optional[int] = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    _require_manager(current_user)
    return officers.list_staff_requests(db, status, limit, offset)


@router.patch("/staff-requests/{request_id}", response_model=StaffRequestOut)
def decide_staff_request(
    request_id: str,
    body: StaffRequestDecision,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    _require_manager(current_user)
    return officers.decide_staff_request(
        db, request_id, body.status, body.role, body.department, current_user.role, current_user.id
    )


def _routing_out(mapping: dict) -> dict:
    return {"department_by_category": mapping, "departments": list(officers.DEPARTMENTS)}


@router.get("/routing", response_model=RoutingOut)
def get_routing(db: Session = Depends(get_db), current_user: AuthUser = Depends(get_current_user)):
    if current_user.role not in officers.VALID_OFFICER_ROLES:
        raise HTTPException(status_code=403, detail="Staff access required")
    return _routing_out(routing.get_routing_map(db))


@router.put("/routing", response_model=RoutingOut)
def update_routing(
    body: RoutingUpdate,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    _require_manager(current_user)
    changes = body.department_by_category
    if not changes:
        raise HTTPException(status_code=422, detail="Nothing to change")
    for category, department in changes.items():
        if category not in routing.CATEGORIES:
            raise HTTPException(status_code=422, detail=f"Unknown category: {category}")
        if department not in officers.DEPARTMENTS:
            raise HTTPException(status_code=422, detail=f"Unknown department: {department}")
    previous = routing.get_routing_map(db)
    updated = routing.save_routing_map(db, changes)
    audit.record_audit(
        db,
        user_id=current_user.id,
        action="routing.update",
        target_table="system_settings",
        record_id=routing.ROUTING_KEY,
        details={"from": previous, "to": updated, "actor_role": current_user.role},
    )
    return _routing_out(updated)
