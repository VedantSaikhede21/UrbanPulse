"""The signed-in user's own settings and display name."""
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.auth.deps import AuthUser, get_current_user
from app.db.models import Citizen, Officer, UserPreference
from app.db.session import get_db
from app.services import audit

router = APIRouter(prefix="/api/me", tags=["preferences"])


class Preferences(BaseModel):
    notify_status: bool = True
    notify_escalation: bool = True
    default_map: Literal["street", "satellite"] = "street"


class PreferencesUpdate(Preferences):
    notify_status: bool
    notify_escalation: bool
    default_map: Literal["street", "satellite"]


class NameUpdate(BaseModel):
    name: str = Field(..., max_length=100)

    @field_validator("name")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("name must not be blank")
        return v.strip()


def _serialize(row: UserPreference | None) -> Preferences:
    if row is None:
        return Preferences()
    return Preferences(
        notify_status=row.notify_status,
        notify_escalation=row.notify_escalation,
        default_map=row.default_map,
    )


@router.get("/preferences", response_model=Preferences)
def get_preferences(db: Session = Depends(get_db), current_user: AuthUser = Depends(get_current_user)):
    return _serialize(db.get(UserPreference, uuid.UUID(current_user.id)))


@router.put("/preferences", response_model=Preferences)
def put_preferences(
    body: PreferencesUpdate,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    user_id = uuid.UUID(current_user.id)
    row = db.get(UserPreference, user_id)
    if row is None:
        row = UserPreference(user_id=user_id)
        db.add(row)
    row.notify_status = body.notify_status
    row.notify_escalation = body.notify_escalation
    row.default_map = body.default_map
    db.commit()
    return _serialize(row)


@router.put("/name")
def put_name(
    body: NameUpdate,
    db: Session = Depends(get_db),
    current_user: AuthUser = Depends(get_current_user),
):
    """Change the name this app shows: the officer record for staff, the citizen record otherwise."""
    user_id = uuid.UUID(current_user.id)
    if current_user.role == "citizen":
        table, row = "citizens", db.get(Citizen, user_id)
    else:
        table, row = "officers", db.get(Officer, user_id)
    if row is None:
        raise HTTPException(status_code=404, detail="No profile found for this account")
    previous, row.name = row.name, body.name
    db.commit()
    if table == "officers":
        audit.record_audit(
            db,
            user_id=current_user.id,
            action="officer.update",
            target_table=table,
            record_id=current_user.id,
            details={"from_name": previous, "to_name": body.name},
        )
    return {"name": body.name}
