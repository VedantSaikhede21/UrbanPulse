from typing import Optional

from pydantic import BaseModel


class TicketOut(BaseModel):
    id: str
    citizen_id: Optional[str] = None
    latitude: float
    longitude: float
    category: str
    severity: str
    description: Optional[str] = None
    status: str
    is_spam: bool
    is_duplicate: bool
    duplicate_of_id: Optional[str] = None
    priority_score: int
    priority_reason: Optional[str] = None
    assigned_officer_id: Optional[str] = None
    verification_status: Optional[str] = None
    verification_reason: Optional[str] = None
    original_media_url: Optional[str] = None
    closure_media_url: Optional[str] = None
    voice_note_url: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    # True when the AI pipeline ran in fallback mode (no Gemini key, or
    # all Gemini calls failed). Frontend uses this to surface a
    # "reasoning unavailable" banner so the user knows the categorization
    # is heuristic, not LLM-driven.
    ai_degraded: bool = False
    # Phase 2.1: ARQ-driven pipeline state. One of
    # 'pending' | 'processing' | 'completed' | 'failed'.
    processing_state: str = "pending"
    # Phase 4: ISO8601 timestamp the citizen UI renders as a
    # countdown. Nullable for pre-migration rows.
    expected_resolution_at: Optional[str] = None
    # When the ticket passed its deadline and was escalated; null otherwise.
    escalated_at: Optional[str] = None
    # The reporter's answer to "is it really fixed?"; null while unanswered.
    resident_verdict: Optional[str] = None
    reopened_count: int = 0
    # Other residents who said "me too".
    support_count: int = 0


class PublicTicketOut(BaseModel):
    """Guest-facing incident shape for public geospatial APIs."""

    id: str
    category: str
    severity: str
    description: Optional[str] = None
    status: str
    latitude: float
    longitude: float
    created_at: Optional[str] = None
    expected_resolution_at: Optional[str] = None
    support_count: int = 0


class NotificationOut(BaseModel):
    id: str
    ticket_id: str
    category: Optional[str] = None
    status: str
    message: str
    timestamp: Optional[str] = None
    read: bool = False
    type: str = "status"