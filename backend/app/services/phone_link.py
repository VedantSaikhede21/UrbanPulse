"""Linking a WhatsApp number to a web account.

A number is only linked after the caller types back a code sent to it, because
linking moves that number's reports into the caller's account.
"""
import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.auth.deps import JWT_SECRET, _merge_citizens
from app.config import settings
from app.db.models import Citizen
from app.db.models_auth import PhoneVerification
from app.services import audit
from app.services.twilio_service import twilio_service

CODE_LIFETIME = timedelta(minutes=10)
RESEND_AFTER = timedelta(seconds=60)
MAX_ATTEMPTS = 5


def _hash(citizen_id: uuid.UUID, code: str) -> str:
    return hmac.new(JWT_SECRET.encode(), f"{citizen_id}:{code}".encode(), hashlib.sha256).hexdigest()


async def send_code(db: Session, citizen_id: uuid.UUID, phone: str) -> dict:
    if not settings.twilio_configured:
        raise HTTPException(
            status_code=503,
            detail="Phone linking needs WhatsApp verification, which is not set up on this server yet.",
        )
    now = datetime.now(timezone.utc)
    pending = db.get(PhoneVerification, citizen_id)
    if pending and now - pending.sent_at < RESEND_AFTER:
        raise HTTPException(status_code=429, detail="A code was just sent. Wait a minute before asking again.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    sent = await twilio_service.send_whatsapp_message(
        f"whatsapp:{phone}",
        f"Your UrbanPulse code is {code}. It works for 10 minutes. If you did not ask for it, ignore this message.",
    )
    if not sent:
        raise HTTPException(
            status_code=502,
            detail="We could not send a WhatsApp message to that number. Send any message to our WhatsApp number, then try again.",
        )
    if not pending:
        pending = PhoneVerification(citizen_id=citizen_id)
        db.add(pending)
    pending.phone = phone
    pending.code_hash = _hash(citizen_id, code)
    pending.attempts = 0
    pending.sent_at = now
    db.commit()
    return {"status": "code_sent", "message": "We sent a 6-digit code to that number on WhatsApp."}


def confirm(db: Session, citizen: Citizen, phone: str, code: str) -> dict:
    pending = db.get(PhoneVerification, citizen.id, with_for_update=True)
    now = datetime.now(timezone.utc)
    if not pending or pending.phone != phone or now - pending.sent_at > CODE_LIFETIME:
        raise HTTPException(status_code=400, detail="That code has expired. Ask for a new one.")
    if pending.attempts >= MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many wrong codes. Ask for a new one.")
    if not hmac.compare_digest(pending.code_hash, _hash(citizen.id, code)):
        pending.attempts += 1
        db.commit()
        raise HTTPException(status_code=400, detail="That code is not right.")
    db.delete(pending)

    # Older rows may hold the number without its "+".
    existing = db.query(Citizen).filter(
        Citizen.phone.in_([phone, phone.lstrip("+")]),
        Citizen.merged_into_id.is_(None),
        Citizen.id != citizen.id,
    ).first()
    if existing:
        _merge_citizens(db, existing, citizen.id, citizen.email, {"name": citizen.name})
        db.refresh(citizen)
        citizen.phone = phone
        db.commit()
        return {"status": "merged", "message": "Number linked. Your WhatsApp reports are now in this account.", "tickets_merged": True}

    citizen.phone = phone
    db.commit()
    audit.record_audit(
        db, user_id=str(citizen.id), action="citizen.link_phone",
        target_table="citizens", record_id=str(citizen.id),
    )
    return {"status": "linked", "message": "Phone number linked."}
