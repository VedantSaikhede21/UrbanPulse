"""Answering a repair, joining, messages, corrections and the public page."""
import uuid

import pytest

from app.db.models import Citizen, Notification
from test_ticket_actions import auth, client, people, photo, resolve, ticket  # noqa: F401  (fixtures)
from test_triage_results import db, make_ticket  # noqa: F401  (fixture)


@pytest.fixture()
def neighbours(db):
    out = []
    for _ in range(3):
        row = Citizen(id=uuid.uuid4(), email=f"{uuid.uuid4().hex}@t.local", name="N")
        db.add(row)
        db.commit()
        db.made.append(row)
        out.append(row)
    return out


@pytest.fixture()
def repaired(db, ticket):
    ticket.status = ticket.verification_status = "verified"
    ticket.closure_media_url = photo()
    db.commit()
    return ticket


def answer(client, t, who, fixed, note=""):
    return client.post(f"/api/tickets/{t.id}/answer", headers=auth(who), json={"fixed": fixed, "note": note})


def titles(db, person):
    db.expire_all()
    return [n.title for n in db.query(Notification).filter(Notification.citizen_id == person.id)]


def test_no_reopens_the_report_with_a_new_deadline(client, db, repaired, people):
    before = repaired.expected_resolution_at
    r = answer(client, repaired, people["citizen"], False, " Still a hole. ")
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["status"], body["resident_verdict"], body["reopened_count"]) == ("in_progress", "not_fixed", 1)
    assert "Still a hole." in body["verification_reason"]
    assert body["expected_resolution_at"] != (before.isoformat() if before else None)
    assert "Water Leak · reopened" in titles(db, people["citizen"])
    assert answer(client, repaired, people["citizen"], True).status_code == 409


def test_a_second_repair_asks_again_and_a_supervisor_joins_after_two_noes(client, db, repaired, people):
    for expected in ("in_progress", "in_progress", "needs_review"):
        body = answer(client, repaired, people["citizen"], False).json()
        assert body["status"] == expected
        r = resolve(client, repaired, people["mine"], photo())
        assert r.status_code == 200, r.text
        assert r.json()["resident_verdict"] is None


def test_yes_settles_a_repair_the_photo_check_was_unsure_about(client, db, repaired, people):
    repaired.status = repaired.verification_status = "needs_review"
    db.commit()
    body = answer(client, repaired, people["citizen"], True).json()
    assert (body["status"], body["resident_verdict"]) == ("verified", "fixed")


def test_only_the_reporter_answers_and_only_after_a_repair(client, ticket, repaired, people, neighbours):
    for who in (neighbours[0], people["mine"], people["admin"]):
        assert answer(client, repaired, who, True).status_code == 404


def test_no_answer_before_the_repair(client, ticket, people):
    assert answer(client, ticket, people["citizen"], True).status_code == 409


def test_joining_counts_once_raises_priority_and_brings_updates(client, db, ticket, people, neighbours):
    ticket.priority_score = 1
    db.commit()
    url = f"/api/tickets/{ticket.id}/join"
    for i, who in enumerate(neighbours, 1):
        for _ in range(2):
            r = client.post(url, headers=auth(who))
            assert (r.status_code, r.json()["support_count"]) == (200, i)
    db.refresh(ticket)
    assert ticket.priority_score == 2
    assert client.post(url, headers=auth(people["citizen"])).status_code == 409
    assert client.post(url, headers=auth(people["mine"])).status_code == 403
    near = client.get("/api/tickets/near", params={"latitude": ticket.latitude, "longitude": ticket.longitude})
    assert next(t for t in near.json() if t["id"] == str(ticket.id))["support_count"] == 3
    mine = client.get("/api/tickets", headers=auth(people["citizen"])).json()
    assert mine[0]["support_count"] == 3
    joined = client.get("/api/me/joined", headers=auth(neighbours[0])).json()
    assert [t["id"] for t in joined] == [str(ticket.id)]
    client.patch(f"/api/tickets/{ticket.id}/status", headers=auth(people["mine"]), json={"status": "in_progress"})
    assert titles(db, neighbours[0]) == ["Water Leak · in progress"]
    assert client.delete(url, headers=auth(neighbours[0])).json()["support_count"] == 2


def test_closed_and_hidden_reports_cannot_be_joined(client, db, repaired, neighbours):
    url = f"/api/tickets/{repaired.id}/join"
    assert client.post(url, headers=auth(neighbours[0])).status_code == 409
    repaired.is_spam = True
    db.commit()
    assert client.post(url, headers=auth(neighbours[0])).status_code == 404


def test_resident_and_staff_can_write_to_each_other(client, db, ticket, people, neighbours):
    url = f"/api/tickets/{ticket.id}/messages"
    assert client.post(url, headers=auth(people["mine"]), json={"body": "Which side?"}).status_code == 201
    assert client.post(url, headers=auth(people["citizen"]), json={"body": "The left."}).status_code == 201
    rows = client.get(url, headers=auth(people["citizen"])).json()
    assert [(m["body"], m["from_staff"], m["mine"]) for m in rows] == [("Which side?", True, False), ("The left.", False, True)]
    assert "Water Leak · message" in titles(db, people["citizen"])
    assert client.post(url, headers=auth(people["citizen"]), json={"body": "  "}).status_code == 422
    assert client.get(url, headers=auth(neighbours[0])).status_code == 404
    assert client.post(url, headers=auth(people["other"]), json={"body": "x"}).status_code == 403
    assert client.get(url, headers=auth(people["roads_head"])).status_code == 404


def test_a_correction_sends_the_report_to_the_right_team(client, db, ticket, people):
    url = f"/api/tickets/{ticket.id}/category"
    change = {"category": "Roads & Potholes", "reason": "It is a pothole"}
    for who, code in (("citizen", 403), ("other", 403), ("roads_head", 404)):
        assert client.patch(url, headers=auth(people[who]), json=change).status_code == code
    assert client.patch(url, headers=auth(people["mine"]), json={**change, "category": "Ghosts"}).status_code == 422
    assert client.patch(url, headers=auth(people["mine"]), json={**change, "reason": " "}).status_code == 422
    r = client.patch(url, headers=auth(people["mine"]), json=change)
    assert r.status_code == 200, r.text
    assert r.json()["category"] == "Roads & Potholes"
    assert r.json()["assigned_officer_id"] != str(people["mine"].id)
    db.refresh(ticket)
    assert ticket.department_id == people["roads_head"].department_id
    assert client.patch(url, headers=auth(people["admin"]), json=change).status_code == 409


def test_the_public_page_hides_people_and_photos(client, db, ticket):
    ticket.description = "Call me on 98765 43210"
    db.commit()
    body = client.get(f"/api/tickets/{ticket.id}/public").json()
    assert "98765" not in body["description"]
    assert not {"citizen_id", "original_media_url", "assigned_officer_id"} & set(body)
    ticket.is_spam = True
    db.commit()
    assert client.get(f"/api/tickets/{ticket.id}/public").status_code == 404
