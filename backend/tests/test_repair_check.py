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


def test_the_analytics_step_names_the_area_and_changes_nothing(db):
    before = db.execute(text("SELECT name, uhs_score FROM wards ORDER BY name")).all()
    state = runtime.TicketState(ticket_id=str(uuid.uuid4()), latitude=19.0771, longitude=72.9986)
    assert "Vashi" in graph.analytics_agent(state)["trace_logs"][-1]["reasoning"]
    assert db.execute(text("SELECT name, uhs_score FROM wards ORDER BY name")).all() == before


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
