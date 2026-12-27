"""The repair check never verifies without evidence, and scores move once."""
import json
import uuid

import pytest
from sqlalchemy import text

from app.agents import graph, runtime
from app.db.models import AuditLog, Citizen
from app.services import pipeline, scoring
from test_triage_results import db, make_ticket, triage  # noqa: F401  (fixture)


def _state(**kw):
    values = dict(ticket_id=str(uuid.uuid4()), category="Water Leak",
                  original_media_url="/a.jpg", closure_media_url="/b.jpg")
    values.update(kw)
    return graph.TicketState(**values)


@pytest.mark.parametrize("answer", [
    "", "garbage", json.dumps({"status": "resolved"}), json.dumps({"status": "needs_review"}),
])
def test_anything_but_a_clear_yes_needs_review(monkeypatch, answer):
    monkeypatch.setattr(graph, "_ask_gemini_with_images", lambda p, u, fallback: answer)
    assert graph.verification_agent(_state())["status"] == "needs_review"


def test_a_clear_yes_verifies(monkeypatch):
    monkeypatch.setattr(graph, "_ask_gemini_with_images",
                        lambda p, u, fallback: json.dumps({"status": "verified", "reasoning": "Fixed."}))
    assert graph.verification_agent(_state())["status"] == "verified"


@pytest.mark.parametrize("missing", ["original_media_url", "closure_media_url"])
def test_one_photo_is_never_enough(monkeypatch, missing):
    monkeypatch.setattr(graph, "_ask_gemini_with_images",
                        lambda *a, **k: pytest.fail("the model was asked about one photo"))
    assert graph.verification_agent(_state(**{missing: None}))["status"] == "needs_review"


def test_a_crashing_check_leaves_needs_review(db):
    class Broken:
        def stream(self, _state):
            raise RuntimeError("boom")

    ticket = make_ticket(db, status="in_progress")
    out = pipeline.run_verification(ticket, "/x.jpg", Broken(), runtime.TicketState, db)
    assert out["status"] == out["verification_status"] == "needs_review"


@pytest.fixture()
def ward(db):
    wid = db.execute(text(
        "INSERT INTO wards (name, boundary, uhs_score) VALUES (:n, "
        "ST_GeomFromText('POLYGON((50 5,51 5,51 6,50 6,50 5))', 4326), 80) RETURNING id"
    ), {"n": uuid.uuid4().hex}).scalar()
    db.commit()
    yield lambda: float(db.execute(text("SELECT uhs_score FROM wards WHERE id=:i"), {"i": wid}).scalar())
    db.execute(text("DELETE FROM wards WHERE id=:i"), {"i": wid})
    db.commit()


def test_ward_score_is_lowered_once_and_restored_once(db, ward):
    ticket = make_ticket(db, severity="high")
    args = (db, ticket.id, 5.5, 50.5, "high")
    for _ in range(3):
        scoring.move_ward_health(*args, restore=False)
    assert ward() == 76.5
    for _ in range(3):
        scoring.move_ward_health(*args, restore=True)
    assert ward() == 80.0


def test_reputation_rises_once_on_verification_and_falls_on_spam(db):
    citizen = Citizen(id=uuid.uuid4(), email=f"{uuid.uuid4().hex}@t.local", name="N", reputation_score=100)
    db.add(citizen)
    db.commit()
    db.made.append(citizen)
    ticket = make_ticket(db, citizen_id=citizen.id)

    def score():
        db.refresh(citizen)
        return citizen.reputation_score

    scoring.reward_verified_report(db, ticket)
    scoring.reward_verified_report(db, ticket)
    assert score() == 102
    scoring.penalise_spam_report(db, ticket)
    scoring.penalise_spam_report(db, ticket)
    assert score() == 82
