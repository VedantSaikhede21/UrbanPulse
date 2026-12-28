"""Triage against a real database: duplicates, timing, routing, deadlines."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.agents import graph, runtime
from app.db.models import AgentLog, Citizen, Department, Notification, Officer, SystemSetting, Ticket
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


def test_the_agents_pick_a_type_when_the_resident_did_not(db):
    ticket = triage(db, make_ticket(db, category="Uncategorized", description="Big pothole on the road"))
    assert ticket.category == "Roads & Potholes"


def test_every_agent_row_records_how_long_it_took(db):
    ticket = triage(db, make_ticket(db))
    rows = db.query(AgentLog).filter(AgentLog.ticket_id == ticket.id).all()
    assert len(rows) == 8 and all(r.latency_ms is not None for r in rows)


@pytest.fixture()
def crew(db):
    """A department of our own, so routing can be checked exactly."""
    dept = Department(id=uuid.uuid4(), name=f"T-{uuid.uuid4().hex[:8]}", code=uuid.uuid4().hex[:8])
    db.add(dept)
    db.commit()
    db.made.append(dept)
    old = db.query(SystemSetting).filter(SystemSetting.key == "department_by_category").first()
    before = dict(old.value) if old else None
    if old:
        old.value = {**before, "Water Leak": dept.name}
    else:
        db.add(SystemSetting(key="department_by_category", value={"Water Leak": dept.name}))
    db.commit()
    yield dept
    row = db.query(SystemSetting).filter(SystemSetting.key == "department_by_category").first()
    if before is None:
        db.delete(row)
    else:
        row.value = before
    db.commit()


def test_routing_follows_the_stored_rules_and_skips_department_heads(db, crew):
    head = Officer(id=uuid.uuid4(), name="Head", department="Roads", department_id=crew.id, role="dept_head")
    db.add(head)
    db.commit()
    db.made.append(head)
    alone = triage(db, make_ticket(db))
    assert (alone.status, alone.department_id, alone.assigned_officer_id) == ("reported", crew.id, None)

    officer = Officer(id=uuid.uuid4(), name="Field", department="Roads", department_id=crew.id, role="officer")
    db.add(officer)
    db.commit()
    db.made.append(officer)
    taken = triage(db, make_ticket(db))
    assert (taken.status, taken.assigned_officer_id) == ("assigned", officer.id)


def test_deadline_is_kept_and_recomputed_only_when_the_category_changes(db):
    due = datetime.now(timezone.utc) + timedelta(hours=99)
    kept = triage(db, make_ticket(db, expected_resolution_at=due))
    assert kept.expected_resolution_at == due

    changed = triage(db, make_ticket(db, category="Uncategorized", expected_resolution_at=due))
    assert changed.category == "Water Leak"
    assert changed.expected_resolution_at - changed.created_at == timedelta(minutes=480)


def test_triage_does_not_undo_staff_work(db):
    ticket = triage(db, make_ticket(db, status="in_progress"))
    assert ticket.status == "in_progress" and ticket.assigned_officer_id is None


def test_the_resident_is_told_when_an_officer_is_assigned(db):
    citizen = Citizen(id=uuid.uuid4(), email=f"{uuid.uuid4().hex}@t.local", name="N")
    db.add(citizen)
    db.commit()
    db.made.append(citizen)
    officer = Officer(id=uuid.uuid4(), name="W", department="Water", role="officer",
                      department_id=db.query(Department).filter(Department.name == "Water").one().id)
    db.add(officer)
    db.commit()
    db.made.append(officer)
    ticket = triage(db, make_ticket(db, citizen_id=citizen.id))
    note = db.query(Notification).filter(Notification.ticket_id == ticket.id).one()
    assert "Water department" in note.message
