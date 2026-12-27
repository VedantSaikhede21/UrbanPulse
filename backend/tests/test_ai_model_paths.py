"""Triage with a fake Gemini client: good, garbled, wrong and failed answers."""
import json
import uuid
from unittest.mock import MagicMock

import pytest

from app.agents import graph


def _state(**kw):
    kw.setdefault("citizen_text", "Water pipe burst near the market")
    return graph.TicketState(ticket_id=str(uuid.uuid4()), **kw)


@pytest.fixture()
def answer(monkeypatch):
    """Set what the fake model returns (a string) or raises (an exception)."""
    client = MagicMock()
    monkeypatch.setattr(graph, "_gemini_client", client)
    monkeypatch.setattr(graph, "GEMINI_AVAILABLE", True)

    def _set(value):
        if isinstance(value, BaseException):
            client.models.generate_content.side_effect = value
        else:
            client.models.generate_content.return_value = MagicMock(text=value)

    yield _set
    graph._record_gemini_success()


def test_a_good_answer_replaces_the_residents_choice(answer):
    answer(json.dumps({"category": "Water Leak", "severity": "high", "reasoning": "Burst pipe."}))
    out = graph.vision_agent(_state(category="Roads & Potholes", severity="low"))
    assert (out["category"], out["severity"]) == ("Water Leak", "high")


@pytest.mark.parametrize("bad", [
    "not json at all",
    "[1, 2]",
    json.dumps({"category": "Alien Invasion", "severity": "apocalyptic"}),
    RuntimeError("503"),
    TimeoutError("deadline"),
])
def test_a_bad_answer_keeps_the_residents_choice_and_says_so(answer, bad):
    answer(bad)
    out = graph.vision_agent(_state(category="Garbage & Sanitation", severity="low"))
    assert (out["category"], out["severity"]) == ("Garbage & Sanitation", "low")
    assert out["trace_logs"][-1]["reasoning"].startswith("AI ")


@pytest.mark.parametrize("text,expected", [
    ("Water pipe burst near the market", "Water Leak"),
    ("Big pothole on the road", "Roads & Potholes"),
    ("इथे खूप कचरा साचला आहे", "Garbage & Sanitation"),
    ("गली की बत्ती बंद है, बिजली नहीं", "Streetlight & Electrical"),
    ("sadak par bada gaddha hai", "Roads & Potholes"),
    ("please help", "Signage & Hazards"),
])
def test_keywords_sort_a_report_with_no_category(monkeypatch, text, expected):
    monkeypatch.setattr(graph, "GEMINI_AVAILABLE", False)
    out = graph.vision_agent(_state(citizen_text=text, category="Uncategorized"))
    assert out["category"] == expected


@pytest.mark.parametrize("bad", [
    json.dumps({"score": 9, "reason": "x"}), json.dumps({"score": "3"}), "nonsense", RuntimeError("x"),
])
def test_priority_score_outside_the_range_is_ignored(answer, bad):
    answer(bad)
    out = graph.priority_agent(_state(severity="low", category="Water Leak"))
    assert out["priority_score"] == 1
    assert "severity" in out["priority_reason"]


def test_summary_does_not_claim_ai_when_there_was_none(monkeypatch):
    monkeypatch.setattr(graph, "GEMINI_AVAILABLE", False)
    assert "not available" in graph.cx_agent(_state())["trace_logs"][-1]["reasoning"]
