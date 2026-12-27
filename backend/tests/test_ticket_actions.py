"""Resolve, review, retry and the trace stream, over HTTP."""
import json
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import main as main_mod
from app.agents import graph
from app.db.models import AuditLog, Citizen, Department, Notification, Officer
from app.services import sla
from app.services.storage import get_storage
from test_pipeline_auth import _auth_headers, _mint_token
from test_triage_results import db, make_ticket  # noqa: F401  (fixture)

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


@pytest.fixture()
def client():
    with TestClient(main_mod.app) as c:
        yield c


@pytest.fixture()
def people(db):
    """Officers and heads in Water and Roads, plus the reporting citizen."""
    departments = {d.name: d.id for d in db.query(Department).all()}
    out = {}
    for key, role, dept in [("mine", "officer", "Water"), ("other", "officer", "Water"),
                            ("head", "dept_head", "Water"), ("roads_head", "dept_head", "Roads"),
                            ("admin", "admin", "Roads")]:
        row = Officer(id=uuid.uuid4(), name=key, department=dept, department_id=departments[dept], role=role)
        db.add(row)
        db.commit()
        db.made.append(row)
        out[key] = row
    citizen = Citizen(id=uuid.uuid4(), email=f"{uuid.uuid4().hex}@t.local", name="C")
    db.add(citizen)
    db.commit()
    db.made.append(citizen)
    out["citizen"] = citizen
    out["water"] = departments["Water"]
    return out


def auth(person, role="citizen"):
    return _auth_headers(_mint_token(str(person.id), f"{person.id}@t.local", role))


@pytest.fixture()
def ticket(db, people):
    key = get_storage().save_bytes(PNG + b"before", ".png", "image/png", prefix="uploads")
    return make_ticket(
        db, citizen_id=people["citizen"].id, status="assigned", assigned_officer_id=people["mine"].id,
        department_id=people["water"], original_media_url=key, processing_state="completed",
    )


def photo():
    return get_storage().save_bytes(PNG, ".png", "image/png", prefix="closures")


def resolve(client, ticket, who, media):
    return client.post(f"/api/tickets/{ticket.id}/resolve", headers=auth(who),
                       json={"closure_media_url": media})


def test_only_the_assigned_officer_or_own_head_may_resolve(client, ticket, people):
    for who in ("other", "roads_head", "citizen"):
        assert resolve(client, ticket, people[who], photo()).status_code == 403


@pytest.mark.parametrize("media", ["", "nothing", "/uploads/missing.png", "javascript:alert(1)"])
def test_resolving_needs_evidence_that_exists(client, ticket, people, media):
    assert resolve(client, ticket, people["mine"], media).status_code == 400


def test_the_report_photo_is_not_proof_of_repair(client, ticket, people):
    assert resolve(client, ticket, people["mine"], ticket.original_media_url).status_code == 400


def test_without_ai_a_repair_waits_for_review_then_is_approved(client, db, ticket, people, monkeypatch):
    monkeypatch.setattr(graph, "GEMINI_AVAILABLE", False)
    res = resolve(client, ticket, people["mine"], photo())
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "needs_review"
    assert res.json()["closure_media_url"].startswith("/uploads/")

    url = f"/api/tickets/{ticket.id}/review"
    body = {"decision": "approve", "note": "Looked on site."}
    for who in ("mine", "roads_head", "citizen"):
        assert client.post(url, headers=auth(people[who]), json=body).status_code == 403
    res = client.post(url, headers=auth(people["head"]), json=body)
    assert res.json()["status"] == res.json()["verification_status"] == "verified", res.text
    assert client.post(url, headers=auth(people["admin"]), json=body).status_code == 409
    assert resolve(client, ticket, people["mine"], photo()).status_code == 409

    db.expire_all()
    assert db.query(AuditLog).filter(AuditLog.record_id == ticket.id, AuditLog.action == "ticket.review").count() == 1
    assert db.query(Notification).filter(Notification.ticket_id == ticket.id).count() == 2
    assert people["citizen"].reputation_score == 102


def test_a_reopened_ticket_goes_back_to_work(client, ticket, people):
    resolve(client, ticket, people["mine"], "https://example.com/after.jpg")
    res = client.post(f"/api/tickets/{ticket.id}/review", headers=auth(people["admin"]),
                      json={"decision": "reopen"})
    assert res.json()["status"] == "in_progress" and res.json()["verification_status"] is None


def test_retry_restarts_only_an_unfinished_triage(client, db, ticket, people):
    url = f"/api/tickets/{ticket.id}/retry-triage"
    assert client.post(url, headers=auth(people["citizen"])).status_code == 409
    db.execute(text("UPDATE tickets SET processing_state='failed' WHERE id=:i"), {"i": ticket.id})
    db.commit()
    stranger = Citizen(id=uuid.uuid4())
    assert client.post(url, headers=auth(stranger)).status_code == 404
    res = client.post(url, headers=auth(people["citizen"]))
    assert res.json()["processing_state"] == "pending", res.text
    assert db.query(AuditLog).filter(AuditLog.record_id == ticket.id,
                                     AuditLog.action == "ticket.retry_triage").count() == 1


def test_the_stream_says_waiting_when_triage_outlasts_it(client, db, ticket, people, monkeypatch):
    monkeypatch.setattr(main_mod, "STREAM_SECONDS", 0)
    db.execute(text("UPDATE tickets SET processing_state='processing' WHERE id=:i"), {"i": ticket.id})
    db.commit()
    body = client.get(f"/api/tickets/{ticket.id}/process", headers=auth(people["citizen"])).text
    events = [json.loads(line[6:]) for line in body.splitlines() if line.startswith("data: ")]
    assert events[-1]["status"] == "waiting"


def test_changing_one_sla_time_keeps_the_others(client, people):
    before = client.get("/api/sla").json()["minutes_by_category"]
    res = client.put("/api/sla", headers=auth(people["admin"]),
                     json={"minutes_by_category": {"Water Leak": 111}})
    assert res.json()["minutes_by_category"] == {**before, "Water Leak": 111}
    client.put("/api/sla", headers=auth(people["admin"]), json={"minutes_by_category": before})
    sla.invalidate_sla_cache()
