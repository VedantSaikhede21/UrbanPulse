"""Triage without a worker, claiming, retries and the overdue sweep."""
import asyncio
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from arq.worker import Retry
from sqlalchemy import text

from app import queue
from app.config import settings
from app.db.models import AgentLog, AuditLog, Citizen, Notification
from app.db.session import SessionLocal
from app.services import escalation, pipeline
from test_triage_results import db, make_ticket  # noqa: F401  (fixture)


@pytest.fixture()
def in_process(monkeypatch):
    monkeypatch.setattr(settings, "TRIAGE_IN_PROCESS", True)
    monkeypatch.setattr(settings, "REDIS_URL", "")
    monkeypatch.setattr(queue, "_arq_pool", None)


def wait_for(db, ticket, state="completed"):
    for _ in range(100):
        db.refresh(ticket)
        if ticket.processing_state == state:
            return
        time.sleep(0.05)
    pytest.fail(f"ticket stayed {ticket.processing_state}")


def test_without_redis_the_api_process_triages(db, in_process):
    ticket = make_ticket(db)
    assert asyncio.run(queue.enqueue_triage(str(ticket.id))) is True
    wait_for(db, ticket)


def test_an_unreachable_redis_falls_back_quickly(db, in_process, monkeypatch):
    monkeypatch.setattr(settings, "REDIS_URL", "redis://127.0.0.1:1/0")
    ticket = make_ticket(db)
    started = time.monotonic()
    assert asyncio.run(queue.enqueue_triage(str(ticket.id))) is True
    assert time.monotonic() - started < 3
    wait_for(db, ticket)


def test_a_queue_nobody_is_reading_is_also_covered(db, in_process, monkeypatch):
    pool = MagicMock(enqueue_job=AsyncMock(), exists=AsyncMock(return_value=0))
    monkeypatch.setattr(queue, "_arq_pool", pool)
    ticket = make_ticket(db)
    asyncio.run(queue.enqueue_triage(str(ticket.id)))
    wait_for(db, ticket)


def test_only_one_of_many_runs_gets_the_ticket(db):
    ticket = make_ticket(db)
    wins = []

    def go():
        with SessionLocal() as session:
            wins.append(queue.claim(session, str(ticket.id)))

    threads = [threading.Thread(target=go) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert wins.count(True) == 1


def test_a_ticket_stuck_in_processing_is_picked_up_again(db, in_process):
    ticket = make_ticket(db, processing_state="processing")
    db.execute(text("UPDATE tickets SET updated_at = now() - interval '1 hour' WHERE id = :i"), {"i": ticket.id})
    db.commit()
    asyncio.run(queue.recover_triage(timedelta(0)))
    wait_for(db, ticket)


def test_tickets_staff_already_hold_are_not_sorted_again(db):
    ticket = make_ticket(db, status="verified")
    assert queue.triage_ticket({}, str(ticket.id))["skipped"] == "handled"
    db.refresh(ticket)
    assert (ticket.status, ticket.processing_state) == ("verified", "completed")


def test_only_the_last_attempt_marks_the_ticket_failed(db, monkeypatch):
    monkeypatch.setattr(pipeline, "run_triage_sync", lambda *a: {"success": False, "error": "x"})
    ticket = make_ticket(db)
    for attempt in (1, 2):
        with pytest.raises(Retry):
            queue.triage_ticket({"job_try": attempt}, str(ticket.id))
        db.refresh(ticket)
        assert ticket.processing_state == "pending"
    assert queue.triage_ticket({"job_try": 3}, str(ticket.id)) == {"ok": False}
    db.refresh(ticket)
    assert ticket.processing_state == "failed"


def test_a_second_run_replaces_the_half_written_trace(db, monkeypatch):
    monkeypatch.setattr("app.agents.graph.GEMINI_AVAILABLE", False)
    ticket = make_ticket(db)
    queue.triage_ticket({}, str(ticket.id))
    ticket.processing_state, ticket.status, ticket.assigned_officer_id = "pending", "reported", None
    db.commit()
    queue.triage_ticket({}, str(ticket.id))
    assert db.query(AgentLog).filter(AgentLog.ticket_id == ticket.id).count() == 8


def test_a_finished_job_does_not_block_a_retry():
    assert queue.WorkerSettings.keep_result == 0


def test_an_overdue_ticket_is_escalated_exactly_once(db):
    citizen = Citizen(id=uuid.uuid4(), email=f"{uuid.uuid4().hex}@t.local", name="N")
    db.add(citizen)
    db.commit()
    db.made.append(citizen)
    past = datetime.now(timezone.utc) - timedelta(hours=1)
    late = make_ticket(db, citizen_id=citizen.id, priority_score=2, expected_resolution_at=past)
    done = make_ticket(db, status="verified", expected_resolution_at=past)
    early = make_ticket(db, expected_resolution_at=datetime.now(timezone.utc) + timedelta(hours=1))

    assert str(late.id) in escalation.escalate_overdue(db)
    assert str(late.id) not in escalation.escalate_overdue(db)
    for t in (late, done, early):
        db.refresh(t)
    assert late.escalated_at and late.priority_score == 3
    assert done.escalated_at is None and early.escalated_at is None
    assert db.query(AuditLog).filter(AuditLog.record_id == late.id, AuditLog.action == "ticket.escalate").count() == 1
    assert db.query(AgentLog).filter(AgentLog.ticket_id == late.id).count() == 1
    assert db.query(Notification).filter(Notification.ticket_id == late.id).one().type == "alert"


def test_the_sweep_gives_a_deadline_to_tickets_without_one(db):
    ticket = make_ticket(db)
    escalation.sweep(db)
    db.refresh(ticket)
    assert ticket.expected_resolution_at - ticket.created_at == timedelta(minutes=480)
