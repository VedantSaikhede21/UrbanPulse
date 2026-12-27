"""Permission matrix: every endpoint against every kind of caller."""
import uuid

import pytest
from fastapi.testclient import TestClient

from app import main
from app.config import settings
from roles import ACTORS, INSIDE, JWT_SECRET, World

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


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    monkeypatch.setattr("app.db.seed.seed_db", lambda: None)
    monkeypatch.setattr(main.pipeline, "run_verification", lambda t, *a: main.tickets.serialize_ticket(t))
    monkeypatch.setattr(settings, "DEV_ALLOW_DELETE", True)
    monkeypatch.setattr(main.sla_service, "upsert_sla_map", lambda db, values: main.sla_service.get_sla_map(db))


def codes(anon, owner, other, officer, officer2, head, head2, admin, super_, inactive):
    return dict(zip(ACTORS, (anon, owner, other, officer, officer2, head, head2, admin, super_, inactive)))


def everyone(code, anon=401):
    return {a: anon if a == "anon" else code for a in ACTORS}


STAFF_ONLY = codes(401, 403, 403, 200, 200, 200, 200, 200, 200, 403)
MANAGERS_ONLY = codes(401, 403, 403, 403, 403, 403, 403, 200, 200, 403)
VIEW_TICKET = codes(401, 200, 404, 200, 200, 200, 404, 200, 200, 404)
CITIZENS = codes(401, 200, 200, 403, 403, 403, 403, 403, 403, 200)


def _report(w):
    return {"category": "Water Leak", "latitude": INSIDE[0], "longitude": INSIDE[1]}


def _new_officer(w):
    w.extra.append(str(uuid.uuid4()))
    return {"name": "Matrix", "department": "Roads", "user_id": w.extra[-1]}


def _request_row(w):
    applicant = str(uuid.uuid4())
    w.extra.append(applicant)
    row = str(uuid.uuid4())
    w.sql(
        "INSERT INTO staff_requests (id, user_id, name, department, status) "
        "VALUES (:id, :uid, 'Applicant', 'Roads', 'pending')",
        id=row, uid=applicant,
    )
    return f"/api/staff-requests/{row}"


def _bad_file():
    return {"file": ("x.exe", b"MZ", "application/x-msdownload")}


# name: (method, path(world), request kwargs(world), expected status by actor)
MATRIX = {
    "me": ("get", lambda w: "/api/me", None, everyone(200)),
    "tickets list": ("get", lambda w: "/api/tickets", None, everyone(200)),
    "tickets near": ("get", lambda w: f"/api/tickets/near?latitude={INSIDE[0]}&longitude={INSIDE[1]}", None, everyone(200, anon=200)),
    "ticket get": ("get", lambda w: f"/api/tickets/{w.ticket}", None, VIEW_TICKET),
    "ticket trace": ("get", lambda w: f"/api/tickets/{w.ticket}/trace", None, VIEW_TICKET),
    "ticket create": ("post", lambda w: "/api/tickets", lambda w: {"json": _report(w)}, everyone(201)),
    # An anonymous caller holding the unguessable ticket id may watch progress.
    "ticket process stream": ("get", lambda w: f"/api/tickets/{w.ticket}/process", None,
                              codes(200, 200, 404, 200, 200, 200, 200, 200, 200, 404)),
    "ticket status": ("patch", lambda w: f"/api/tickets/{w.ticket}/status",
                      lambda w: {"json": {"status": "in_progress"}},
                      codes(401, 403, 403, 200, 403, 200, 404, 200, 200, 403)),
    "ticket assign": ("patch", lambda w: f"/api/tickets/{w.ticket}/assign",
                      lambda w: {"json": {"officer_id": w.ids["officer2"]}},
                      codes(401, 403, 403, 403, 403, 200, 404, 200, 200, 403)),
    "ticket delete": ("delete", lambda w: f"/api/tickets/{w.ticket}", None, MANAGERS_ONLY),
    "officer queue": ("get", lambda w: "/api/officers/queue", None, STAFF_ONLY),
    "officers list": ("get", lambda w: "/api/officers", None, STAFF_ONLY),
    "officer create": ("post", lambda w: "/api/officers", lambda w: {"json": _new_officer(w)},
                       codes(401, 403, 403, 403, 403, 403, 403, 201, 201, 403)),
    "officer update": ("patch", lambda w: f"/api/officers/{w.ids['officer2']}",
                       lambda w: {"json": {"name": "Renamed"}}, MANAGERS_ONLY),
    "staff request create": ("post", lambda w: "/api/staff-requests",
                             lambda w: {"json": {"name": "Me", "department": "Roads"}},
                             codes(401, 201, 201, 409, 409, 409, 409, 409, 409, 409)),
    "staff request mine": ("get", lambda w: "/api/staff-requests/mine", None, everyone(200)),
    "staff request list": ("get", lambda w: "/api/staff-requests?status=pending", None, MANAGERS_ONLY),
    "staff request decide": ("patch", _request_row, lambda w: {"json": {"status": "rejected"}}, MANAGERS_ONLY),
    "routing get": ("get", lambda w: "/api/routing", None, STAFF_ONLY),
    "routing put": ("put", lambda w: "/api/routing",
                    lambda w: {"json": {"department_by_category": {"Water Leak": "Water"}}}, MANAGERS_ONLY),
    "audit": ("get", lambda w: "/api/audit", None, MANAGERS_ONLY),
    "demo seed": ("post", lambda w: "/api/demo/seed", None, MANAGERS_ONLY),
    # 503: no Twilio in tests, so residents are told linking is unavailable.
    "link phone": ("post", lambda w: "/api/citizen/link-phone", lambda w: {"json": {"phone": "+919876543210"}},
                   codes(401, 503, 503, 403, 403, 403, 403, 403, 403, 503)),
    # 400: the file type is refused, which means the caller got past the gate.
    "upload": ("post", lambda w: "/api/upload", lambda w: {"files": _bad_file()}, everyone(400)),
    "closure media": ("post", lambda w: f"/api/tickets/{w.ticket}/closure-media", lambda w: {"files": _bad_file()},
                      codes(401, 403, 403, 400, 403, 400, 400, 400, 400, 403)),
    "resolve": ("post", lambda w: f"/api/tickets/{w.ticket}/resolve",
                lambda w: {"json": {"closure_media_url": "uploads/x.jpg"}},
                codes(401, 403, 403, 200, 200, 200, 200, 200, 200, 403)),
    "notifications": ("get", lambda w: "/api/notifications", None, everyone(200)),
    "notification read": ("patch", lambda w: f"/api/notifications/{uuid.uuid4()}/read", None,
                          codes(401, 404, 404, 403, 403, 403, 403, 403, 403, 404)),
    "notifications read all": ("post", lambda w: "/api/notifications/mark-all-read", None, CITIZENS),
    "agent metrics": ("get", lambda w: "/api/agents/metrics", None, STAFF_ONLY),
    "sla put": ("put", lambda w: "/api/sla", lambda w: {"json": {"minutes_by_category": {"Water Leak": 1440}}},
                codes(401, 403, 403, 403, 403, 403, 403, 200, 200, 403)),
    "external health": ("get", lambda w: "/api/health/external", None, STAFF_ONLY),
    "sla get": ("get", lambda w: "/api/sla", None, everyone(200, anon=200)),
    "ward scores": ("get", lambda w: "/api/analytics/wards", None, everyone(200, anon=200)),
    "city pulse": ("get", lambda w: "/api/analytics/city-pulse", None, everyone(200, anon=200)),
}

# Endpoints owned by other areas that still let these callers in. The matrix
# leaves these cells out; test_known_gaps states what they should answer.
GAPS = [
    ("ticket process stream", "head2"),
    ("closure media", "head2"),
    ("resolve", "officer2"),
    ("resolve", "head2"),
    ("sla put", "officer"),
    ("sla put", "officer2"),
    ("sla put", "head"),
    ("sla put", "head2"),
]


def _call(client, world, name, actor):
    method, path, kwargs, _ = MATRIX[name]
    url = path(world)
    extra = kwargs(world) if kwargs else {}
    return getattr(client, method)(url, headers=world.headers(actor), **extra)


CELLS = [(name, actor) for name in MATRIX for actor in ACTORS if (name, actor) not in GAPS]


@pytest.mark.parametrize("name,actor", CELLS)
def test_matrix(client, world, name, actor):
    res = _call(client, world, name, actor)
    assert res.status_code == MATRIX[name][3][actor], res.text[:300]


@pytest.mark.xfail(reason="endpoint belongs to another area; needs app.auth.scope")
@pytest.mark.parametrize("name,actor", GAPS)
def test_known_gaps(client, world, name, actor):
    assert _call(client, world, name, actor).status_code in (403, 404)


@pytest.mark.parametrize("actor,expected_department", [("head", "Roads"), ("head2", "Water")])
def test_dept_head_lists_only_own_department(client, world, actor, expected_department):
    water = world.add_ticket(category="Water Leak")
    headers = world.headers(actor)
    listed = {t["id"] for t in client.get("/api/tickets", headers=headers).json()}
    queued = {t["id"] for t in client.get("/api/officers/queue", headers=headers).json()}
    mine, theirs = (world.ticket, water) if expected_department == "Roads" else (water, world.ticket)
    for ids in (listed, queued):
        assert mine in ids and theirs not in ids
    roster = client.get("/api/officers", headers=headers).json()
    assert {o["department"] for o in roster} == {expected_department}


def test_queue_scope_and_needs_review(client, world):
    review = world.add_ticket(status="needs_review", officer=world.ids["officer"])
    unassigned = world.add_ticket()

    def queue(actor):
        return {t["id"] for t in client.get("/api/officers/queue", headers=world.headers(actor)).json()}

    assert queue("officer") == {world.ticket, review}
    assert queue("officer2") == set()
    for actor in ("head", "admin", "super"):  # they have officer rows too
        assert {world.ticket, review, unassigned} <= queue(actor), actor
