"""Sign-in, roles, staff requests, officer rules and ticket rules."""
import uuid

import pytest
from fastapi.testclient import TestClient

from app import main
from app.auth import deps
from app.config import settings
from app.services import phone_link
from roles import INSIDE, JWT_SECRET, World, bearer, token

pytestmark = pytest.mark.skipif(
    not JWT_SECRET or JWT_SECRET == "placeholder-secret",
    reason="SUPABASE_JWT_SECRET required to mint production-verifiable tokens",
)


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture()
def world():
    w = World()
    yield w
    w.close()


def new_user(world):
    world.extra.append(str(uuid.uuid4()))
    return world.extra[-1]


def report(**changes):
    return {"category": "Water Leak", "latitude": INSIDE[0], "longitude": INSIDE[1], **changes}


def notes(world, ticket):
    return [r[0] for r in world.sql("SELECT title FROM notifications WHERE ticket_id = :t", t=ticket)]


# ── Identity ─────────────────────────────────────────────


def test_login_metadata_never_grants_a_role(client, world):
    user = new_user(world)
    me = client.get("/api/me", headers=bearer(user, metadata={"role": "super_admin"})).json()
    assert me["role"] == "citizen" and me["officer_status"] is None


def test_staff_role_comes_from_the_officers_table(client, world):
    me = client.get("/api/me", headers=world.headers("super")).json()  # no role in metadata
    assert (me["role"], me["officer_status"], me["department"]) == ("super_admin", "active", "Roads")


def test_inactive_officer_loses_access_at_once(client, world):
    headers = world.headers("officer")
    assert client.get("/api/officers/queue", headers=headers).status_code == 200
    res = client.patch(
        f"/api/officers/{world.ids['officer']}", headers=world.headers("admin"), json={"is_active": False}
    )
    assert res.status_code == 200
    assert client.get("/api/officers/queue", headers=headers).status_code == 403  # same token
    me = client.get("/api/me", headers=headers).json()
    assert (me["role"], me["officer_status"]) == ("citizen", "inactive")


def test_expired_session_is_a_401_with_a_plain_message(client, world):
    res = client.get("/api/me", headers=bearer(new_user(world), minutes=-1))
    assert res.status_code == 401
    assert "expired" in res.json()["detail"]


def test_token_is_never_accepted_unverified(client, world, monkeypatch):
    """Development with no secret used to skip the signature check."""
    monkeypatch.setattr(deps, "JWT_SECRET", "placeholder-secret")
    res = client.get("/api/me", headers=bearer(new_user(world)))
    assert res.status_code == 500


def _whatsapp_citizen(world, phone, email=None):
    row = new_user(world)
    world.sql(
        "INSERT INTO citizens (id, name, phone, email) VALUES (:id, 'WhatsApp', :phone, :email)",
        id=row, phone=phone, email=email or f"{phone}@whatsapp.urbanpulse",
    )
    world.add_ticket(citizen=row)
    return row


def test_phone_in_login_metadata_does_not_take_over_reports(client, world):
    victim = _whatsapp_citizen(world, "+919811111111")
    thief = new_user(world)
    res = client.get("/api/tickets", headers=bearer(thief, metadata={"phone": "+919811111111"}))
    assert res.json() == []
    assert world.sql("SELECT phone FROM citizens WHERE id = :i", i=victim)[0][0] == "+919811111111"


def test_email_typed_into_whatsapp_does_not_lock_out_its_owner(client, world):
    email = f"{uuid.uuid4().hex[:8]}@perm.test"
    other = _whatsapp_citizen(world, "+919822222222", email=email)
    owner = new_user(world)
    assert client.get("/api/me", headers=bearer(owner, email=email)).status_code == 200
    assert world.sql("SELECT email FROM citizens WHERE id = :i", i=other)[0][0].endswith("@whatsapp.urbanpulse")


# ── Staff requests ───────────────────────────────────────


def test_staff_request_to_working_access(client, world):
    user = new_user(world)
    headers = bearer(user, email="new.officer@perm.test")
    res = client.post(
        "/api/staff-requests", headers=headers,
        json={"name": "  Nina Rao ", "department": "Water", "reason": "I joined this week"},
    )
    assert res.status_code == 201
    body = res.json()
    assert set(body) == {"id", "user_id", "name", "email", "department", "reason", "status", "created_at", "decided_at"}
    assert (body["name"], body["status"], body["email"]) == ("Nina Rao", "pending", "new.officer@perm.test")

    me = client.get("/api/me", headers=headers).json()
    assert (me["role"], me["officer_status"], me["department"]) == ("citizen", "pending", "Water")
    assert client.get("/api/officers/queue", headers=headers).status_code == 403
    again = client.post("/api/staff-requests", headers=headers, json={"name": "N", "department": "Water"})
    assert again.status_code == 409

    pending = client.get("/api/staff-requests?status=pending", headers=world.headers("admin")).json()
    assert body["id"] in [r["id"] for r in pending]
    decided = client.patch(
        f"/api/staff-requests/{body['id']}", headers=world.headers("admin"), json={"status": "approved"}
    )
    assert decided.status_code == 200 and decided.json()["decided_at"]

    me = client.get("/api/me", headers=headers).json()
    assert (me["role"], me["officer_status"], me["name"]) == ("officer", "active", "Nina Rao")
    assert client.get("/api/officers/queue", headers=headers).status_code == 200
    repeat = client.patch(
        f"/api/staff-requests/{body['id']}", headers=world.headers("admin"), json={"status": "rejected"}
    )
    assert repeat.status_code == 409


def test_rejected_request_can_be_sent_again(client, world):
    headers = bearer(new_user(world))
    first = client.post("/api/staff-requests", headers=headers, json={"name": "R", "department": "Roads"}).json()
    client.patch(f"/api/staff-requests/{first['id']}", headers=world.headers("super"), json={"status": "rejected"})
    assert client.get("/api/staff-requests/mine", headers=headers).json()["status"] == "rejected"
    assert client.get("/api/me", headers=headers).json()["officer_status"] is None
    again = client.post("/api/staff-requests", headers=headers, json={"name": "R", "department": "Roads"})
    assert again.status_code == 201


def test_approval_rules(client, world):
    headers = bearer(new_user(world))
    bad = client.post("/api/staff-requests", headers=headers, json={"name": "B", "department": "Parks"})
    assert bad.status_code == 422
    row = client.post("/api/staff-requests", headers=headers, json={"name": "B", "department": "Roads"}).json()
    url = f"/api/staff-requests/{row['id']}"
    refused = client.patch(url, headers=world.headers("admin"), json={"status": "approved", "role": "super_admin"})
    assert refused.status_code == 403
    assert client.get("/api/staff-requests/mine", headers=headers).json()["status"] == "pending"
    ok = client.patch(
        url, headers=world.headers("admin"),
        json={"status": "approved", "role": "dept_head", "department": "Sanitation"},
    )
    assert ok.status_code == 200
    me = client.get("/api/me", headers=headers).json()
    assert (me["role"], me["department"]) == ("dept_head", "Sanitation")


# ── Officers ─────────────────────────────────────────────


def test_unknown_department_is_refused(client, world):
    admin = world.headers("admin")
    res = client.post("/api/officers", headers=admin, json={"name": "X", "department": "Parks"})
    assert res.status_code == 422
    res = client.patch(f"/api/officers/{world.ids['officer']}", headers=admin, json={"department": "Parks"})
    assert res.status_code == 422
    assert world.sql("SELECT count(*) FROM departments WHERE name = 'Parks'")[0][0] == 0


def test_update_all_officer_fields(client, world):
    res = client.patch(
        f"/api/officers/{world.ids['officer']}", headers=world.headers("admin"),
        json={"name": "New Name", "role": "dept_head", "department": "Water", "is_active": True},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["name"], body["role"], body["department"]) == ("New Name", "dept_head", "Water")
    assert body["department_id"]


def test_super_admin_and_self_protection(client, world):
    # Make the world's super_admin the only active one for this test.
    others = [r[0] for r in world.sql(
        "UPDATE officers SET is_active = false WHERE role = 'super_admin' AND is_active AND id != :i "
        "RETURNING id::text", i=world.ids["super"],
    )]
    try:
        target = f"/api/officers/{world.ids['super']}"
        for change in ({"role": "admin"}, {"is_active": False}):
            assert client.patch(target, headers=world.headers("admin"), json=change).status_code == 403
            assert client.patch(target, headers=world.headers("super"), json=change).status_code == 409
        mine = f"/api/officers/{world.ids['admin']}"
        assert client.patch(mine, headers=world.headers("admin"), json={"is_active": False}).status_code == 409
        promote = client.patch(mine, headers=world.headers("admin"), json={"role": "super_admin"})
        assert promote.status_code == 403
        # With a second super_admin the first can step down.
        assert client.patch(mine, headers=world.headers("super"), json={"role": "super_admin"}).status_code == 200
        assert client.patch(target, headers=world.headers("super"), json={"role": "admin"}).status_code == 200
    finally:
        for officer_id in others:
            world.sql("UPDATE officers SET is_active = true WHERE id = :i", i=officer_id)


# ── Routing, SLA audit, audit filters ────────────────────


def test_routing_update_is_validated_and_audited(client, world):
    admin = world.headers("admin")
    for bad in ({"Noise": "Roads"}, {"Water Leak": "Police"}, {}):
        assert client.put("/api/routing", headers=admin, json={"department_by_category": bad}).status_code == 422
    res = client.put("/api/routing", headers=admin, json={"department_by_category": {"Water Leak": "Roads"}})
    assert res.status_code == 200
    assert res.json()["department_by_category"]["Water Leak"] == "Roads"
    assert res.json()["departments"] == ["Roads", "Water", "Sanitation", "Electrical"]
    try:
        rows = client.get(
            f"/api/audit?action=routing.update&user_id={world.ids['admin']}", headers=admin
        ).json()
        assert len(rows) == 1
        assert rows[0]["details"]["to"]["Water Leak"] == "Roads"
        assert rows[0]["details"]["record_key"] == "department_by_category"
    finally:
        world.sql("DELETE FROM system_settings WHERE key = 'department_by_category'")


def test_audit_filters_and_offset(client, world):
    admin = world.headers("admin")
    for name in ("one", "two"):
        client.patch(f"/api/officers/{world.ids['officer']}", headers=admin, json={"name": name})
    base = f"/api/audit?user_id={world.ids['admin']}&target_table=officers"
    rows = client.get(base, headers=admin).json()
    assert [r["details"]["to"]["name"] for r in rows] == ["two", "one"]
    assert client.get(base + "&limit=1&offset=1", headers=admin).json() == rows[1:]
    assert client.get("/api/audit?user_id=nonsense", headers=admin).status_code == 422


# ── Creating tickets ─────────────────────────────────────


@pytest.mark.parametrize("change,word", [
    ({"category": "Noise"}, "categories"),
    ({"severity": "catastrophic"}, "Severity"),
    ({"latitude": 12.97, "longitude": 77.59}, "outside the area"),
    ({"description": "x" * 2001}, "description"),
    ({"original_media_url": "u" * 600}, "upload it again"),
])
def test_bad_report_is_a_422_with_a_plain_message(client, world, change, word):
    res = client.post("/api/tickets", headers=world.headers("owner"), json=report(**change))
    assert res.status_code == 422, res.text
    assert isinstance(res.json()["detail"], str) and word in res.json()["detail"]


def test_a_report_can_be_sent_without_a_type(client, world):
    res = client.post("/api/tickets", headers=world.headers("owner"), json=report(category="Uncategorized"))
    assert res.status_code == 201, res.text
    world.tickets.append(res.json()["id"])


def test_client_cannot_choose_status_or_priority(client, world):
    for actor in ("owner", "admin"):
        res = client.post(
            "/api/tickets", headers=world.headers(actor),
            json=report(status="verified", priority_score=3, priority_reason="mine", location_source="x" * 99),
        )
        assert res.status_code == 201, res.text
        world.tickets.append(res.json()["id"])
        body = res.json()
        assert (body["status"], body["priority_score"], body["priority_reason"]) == ("reported", 2, None)


def test_staff_report_has_no_citizen_and_is_still_readable(client, world):
    res = client.post("/api/tickets", headers=world.headers("officer"), json=report())
    ticket = res.json()["id"]
    world.tickets.append(ticket)
    assert res.json()["citizen_id"] is None
    audit = world.sql(
        "SELECT user_id::text FROM audit_logs WHERE record_id = :t AND action = 'ticket.create'", t=ticket
    )
    assert audit[0][0] == world.ids["officer"]
    admin = world.headers("admin")
    assert client.get(f"/api/tickets/{ticket}", headers=admin).status_code == 200
    assert any(t["id"] == ticket for t in client.get("/api/tickets", headers=admin).json())
    assigned = client.patch(
        f"/api/tickets/{ticket}/assign", headers=admin, json={"officer_id": world.ids["officer2"]}
    )
    assert assigned.status_code == 200
    assert client.get(f"/api/tickets/{ticket}", headers=world.headers("owner")).status_code == 404


def test_ticket_list_paging_keeps_the_shape(client, world):
    for _ in range(2):
        world.add_ticket(citizen=world.ids["owner"])
    headers = world.headers("owner")
    everything = client.get("/api/tickets", headers=headers).json()
    assert len(everything) == 3
    assert client.get("/api/tickets?limit=2", headers=headers).json() == everything[:2]
    assert client.get("/api/tickets?limit=2&offset=2", headers=headers).json() == everything[2:]


# ── Status and assignment ────────────────────────────────


def set_status(client, world, actor, status, ticket=None):
    return client.patch(
        f"/api/tickets/{ticket or world.ticket}/status", headers=world.headers(actor), json={"status": status}
    )


def test_officer_may_only_start_work(client, world):
    for status in ("verified", "resolved", "reported", "needs_review"):
        assert set_status(client, world, "officer", status).status_code in (403, 409), status
    assert set_status(client, world, "officer", "in_progress").status_code == 200
    assert notes(world, world.ticket) == ["Roads & Potholes · in progress"]
    assert set_status(client, world, "officer", "assigned").status_code == 403


def test_nobody_sets_resolved_or_verified_directly(client, world):
    for status in ("verified", "resolved"):
        assert set_status(client, world, "super", status).status_code == 409, status
    assert set_status(client, world, "super", "banana").status_code == 422


def test_approving_a_needs_review_ticket(client, world):
    ticket = world.add_ticket(status="needs_review", officer=world.ids["officer"], citizen=world.ids["owner"])
    assert set_status(client, world, "officer", "verified", ticket).status_code == 403
    assert set_status(client, world, "head", "verified", ticket).status_code == 200
    assert notes(world, ticket) == ["Roads & Potholes · verified"]


def test_assigning_marks_a_reported_ticket_assigned_and_notifies(client, world):
    ticket = world.add_ticket(citizen=world.ids["owner"])
    assert set_status(client, world, "admin", "assigned", ticket).status_code == 409  # nobody to do it
    res = client.patch(
        f"/api/tickets/{ticket}/assign", headers=world.headers("head"),
        json={"officer_id": world.ids["officer"]},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "assigned"
    assert world.sql("SELECT department_id FROM tickets WHERE id = :t", t=ticket)[0][0]
    assert notes(world, ticket) == ["Roads & Potholes · assigned"]


def test_dept_head_cannot_assign_outside_the_department(client, world):
    outsider = str(uuid.uuid4())
    world.extra.append(outsider)
    world.add_officer(outsider, "officer", "Water")
    res = client.patch(
        f"/api/tickets/{world.ticket}/assign", headers=world.headers("head"), json={"officer_id": outsider}
    )
    assert res.status_code == 403


def test_delete_guard(client, world, monkeypatch):
    monkeypatch.setattr(settings, "DEV_ALLOW_DELETE", True)
    admin = world.headers("admin")
    assert client.delete("/api/tickets/not-a-uuid", headers=admin).status_code == 404
    monkeypatch.setattr(settings, "ENV", "production")
    assert client.delete(f"/api/tickets/{world.ticket}", headers=admin).status_code == 403


def test_demo_seed_needs_a_manager(client, world, monkeypatch):
    called = []
    monkeypatch.setattr("app.db.seed.seed_db", lambda: called.append(1))
    assert client.post("/api/demo/seed").status_code == 401
    assert client.post("/api/demo/seed", headers=world.headers("owner")).status_code == 403
    assert not called


# ── Linking a phone ──────────────────────────────────────


@pytest.fixture()
def outbox(monkeypatch):
    sent = []

    async def send(to, body):
        sent.append((to, body))
        return True

    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "AC-test")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "test")
    monkeypatch.setattr(phone_link.twilio_service, "send_whatsapp_message", send)
    return sent


def _code(outbox):
    return outbox[-1][1].split("code is ")[1][:6]


def _link(client, headers, **body):
    return client.post("/api/citizen/link-phone", headers=headers, json=body)


def test_phone_is_linked_only_with_the_code_sent_to_it(client, world, outbox):
    old = _whatsapp_citizen(world, "+919833333333")
    headers = world.headers("owner")
    res = _link(client, headers, phone="+91 98333 33333")
    assert res.json()["status"] == "code_sent"
    assert outbox[0][0] == "whatsapp:+919833333333"
    assert len(client.get("/api/tickets", headers=headers).json()) == 1  # nothing moved yet
    assert _link(client, headers, phone="+919833333333").status_code == 429

    wrong = "000000" if _code(outbox) != "000000" else "111111"
    assert _link(client, headers, phone="+919833333333", code=wrong).status_code == 400
    res = _link(client, headers, phone="+919833333333", code=_code(outbox))
    assert res.json()["status"] == "merged", res.text
    assert len(client.get("/api/tickets", headers=headers).json()) == 2
    rows = dict(world.sql("SELECT id::text, phone FROM citizens WHERE id IN (:a, :b)", a=old, b=world.ids["owner"]))
    assert rows == {old: None, world.ids["owner"]: "+919833333333"}


def test_wrong_codes_run_out(client, world, outbox):
    headers = world.headers("owner")
    _link(client, headers, phone="+919844444444")
    right = _code(outbox)
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(4):
        assert _link(client, headers, phone="+919844444444", code=wrong).status_code == 400
    main.limiter.reset()
    assert _link(client, headers, phone="+919844444444", code=wrong).status_code == 400
    assert _link(client, headers, phone="+919844444444", code=right).status_code == 429


def test_linking_says_so_without_twilio(client, world):
    res = _link(client, world.headers("owner"), phone="+919855555555")
    assert res.status_code == 503 and "not set up" in res.json()["detail"]


# ── First super_admin ────────────────────────────────────


def test_bootstrap_super_admin(client, world, capsys):
    from scripts.create_super_admin import main as bootstrap

    email = f"{world.ids['owner'][:8]}@perm.test"
    with pytest.raises(SystemExit, match="already exists"):
        bootstrap([email])
    bootstrap([email, "--force"])
    assert client.get("/api/me", headers=world.headers("owner")).json()["role"] == "super_admin"
