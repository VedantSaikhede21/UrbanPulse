"""Routes for answering a repair, joining a report, messages and corrections."""
from typing import List, Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.auth.deps import AuthUser, get_current_user
from app.db.session import get_db
from app.limiter import limiter
from app.schemas.tickets import PublicTicketOut, TicketOut
from app.services import residents

router = APIRouter(prefix="/api", tags=["residents"])


class RepairAnswer(BaseModel):
    fixed: bool
    note: str = Field(default="", max_length=500)

    @field_validator("note")
    @classmethod
    def trimmed(cls, v: str) -> str:
        return v.strip()


class Message(BaseModel):
    body: str = Field(..., max_length=1000)

    @field_validator("body")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Write something first.")
        return v.strip()


class Correction(BaseModel):
    category: str
    reason: str = Field(..., max_length=300)

    @field_validator("reason")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Say why in a few words.")
        return v.strip()


class MessageOut(BaseModel):
    id: str
    from_staff: bool
    mine: bool
    body: str
    created_at: str


class PublicReportOut(PublicTicketOut):
    area: Optional[str] = None
    civic_body: Optional[str] = None
    helplines: List[str] = []
    escalated: bool = False
    resident_verdict: Optional[str] = None
    reopened_count: int = 0
    updated_at: Optional[str] = None


@router.post("/tickets/{ticket_id}/answer", response_model=TicketOut)
def answer_repair(
    ticket_id: str, body: RepairAnswer,
    db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user),
):
    return residents.answer_repair(db, ticket_id, user, body.fixed, body.note)


@router.post("/tickets/{ticket_id}/join", response_model=PublicTicketOut)
@limiter.limit("30/minute")
def join(
    request: Request, ticket_id: str,
    db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user),
):
    return residents.join(db, ticket_id, user)


@router.delete("/tickets/{ticket_id}/join", response_model=PublicTicketOut)
def leave(ticket_id: str, db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user)):
    return residents.leave(db, ticket_id, user)


@router.get("/me/joined", response_model=List[PublicTicketOut])
def joined(db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user)):
    return residents.joined(db, user)


@router.get("/tickets/{ticket_id}/messages", response_model=List[MessageOut])
def list_messages(ticket_id: str, db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user)):
    return residents.list_messages(db, ticket_id, user)


@router.post("/tickets/{ticket_id}/messages", response_model=MessageOut, status_code=201)
@limiter.limit("20/minute")
def send_message(
    request: Request, ticket_id: str, body: Message,
    db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user),
):
    return residents.send_message(db, ticket_id, user, body.body)


@router.patch("/tickets/{ticket_id}/category", response_model=TicketOut)
def correct_category(
    ticket_id: str, body: Correction,
    db: Session = Depends(get_db), user: AuthUser = Depends(get_current_user),
):
    return residents.correct_category(db, ticket_id, user, body.category, body.reason)


@router.get("/tickets/{ticket_id}/public", response_model=PublicReportOut)
@limiter.limit("60/minute")
def public_report(request: Request, ticket_id: str, db: Session = Depends(get_db)):
    return residents.public_report(db, ticket_id)
