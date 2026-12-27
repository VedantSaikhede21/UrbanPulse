"""Triage against a real database: duplicates, timing, routing, deadlines."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.agents import graph, runtime
from app.db.models import AgentLog, Citizen, Department, Officer, SystemSetting, Ticket
from app.db.session import SessionLocal
from app.services import pipeline

runtime.load_graphs()


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setattr(graph, "GEMINI_AVAILABLE", False)
    session = SessionLocal()
    made = []
    session.made = made
    yield session
    session.rollback()
    for row in reversed(made):
        session.query(type(row)).filter(type(row).id == row.id).delete()
    session.commit()
    session.close()


def make_ticket(db, **kw):
    spot = kw.pop("spot", (uuid.uuid4().int % 1000) / 10000)
    values = dict(
        latitude=10.0 + spot, longitude=70.0 + spot, category="Water Leak", severity="medium",
        description="Pipe leaking", status="reported", priority_score=2,
    )
    values.update(kw)
    ticket = Ticket(**values)
    db.add(ticket)
    db.commit()
    db.made.append(ticket)
    return ticket


def triage(db, ticket):
    result = pipeline.run_triage_sync(ticket, runtime.triage_graph, runtime.TicketState, db)
    assert result["success"], result
    db.refresh(ticket)
    return ticket


def test_a_duplicate_links_to_the_open_parent_never_to_a_duplicate(db):
    first = triage(db, make_ticket(db, spot=0.5))
    second = triage(db, make_ticket(db, spot=0.5))
    third = triage(db, make_ticket(db, spot=0.5))
    assert not first.is_duplicate and first.duplicate_of_id is None
    assert second.duplicate_of_id == first.id and third.duplicate_of_id == first.id
    # Sorting the parent again must not point it at its own duplicates.
    assert triage(db, first).duplicate_of_id is None


def test_every_agent_row_records_how_long_it_took(db):
    ticket = triage(db, make_ticket(db))
    rows = db.query(AgentLog).filter(AgentLog.ticket_id == ticket.id).all()
    assert len(rows) == 8 and all(r.latency_ms is not None for r in rows)
