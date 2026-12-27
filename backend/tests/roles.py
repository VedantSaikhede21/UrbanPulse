"""Every kind of caller the permission tests need, on a real database."""
import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from sqlalchemy import create_engine, text

JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
DATABASE_URL = os.environ.get("DATABASE_URL")
INSIDE = (19.0330, 73.0650)  # Kharghar

ACTORS = (
    "anon", "owner", "other", "officer", "officer2",
    "head", "head2", "admin", "super", "inactive",
)


def token(sub, email=None, metadata=None, minutes=5):
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": sub,
            "email": email or f"{sub[:8]}@perm.test",
            "aud": "authenticated",
            "role": "authenticated",
            "iat": int((now - timedelta(minutes=10)).timestamp()),
            "exp": int((now + timedelta(minutes=minutes)).timestamp()),
            "user_metadata": metadata or {},
        },
        JWT_SECRET,
        algorithm="HS256",
    )


def bearer(sub, **kw):
    return {"Authorization": f"Bearer {token(sub, **kw)}"}


class World:
    """One ticket owned by `owner`, assigned to `officer`, in Roads."""

    STAFF = {
        "officer": ("officer", "Roads", True),
        "officer2": ("officer", "Roads", True),
        "head": ("dept_head", "Roads", True),
        "head2": ("dept_head", "Water", True),
        "admin": ("admin", "Roads", True),
        "super": ("super_admin", "Roads", True),
        "inactive": ("officer", "Roads", False),
    }

    def __init__(self):
        self.engine = create_engine(DATABASE_URL)
        self.ids = {a: str(uuid.uuid4()) for a in ACTORS if a != "anon"}
        self.tickets, self.extra = [], []
        for actor, (role, dept, active) in self.STAFF.items():
            self.add_officer(self.ids[actor], role, dept, active)
        self.sql(
            "INSERT INTO citizens (id, name, email) VALUES (:id, 'Owner', :email)",
            id=self.ids["owner"], email=f"{self.ids['owner'][:8]}@perm.test",
        )
        self.ticket = self.add_ticket(
            status="assigned", officer=self.ids["officer"], citizen=self.ids["owner"]
        )

    def add_officer(self, officer_id, role, dept="Roads", active=True):
        self.sql(
            "INSERT INTO officers (id, name, department, department_id, role, is_active) "
            "VALUES (:id, :name, :dept, (SELECT id FROM departments WHERE name = :dept), :role, :active)",
            id=officer_id, name=f"Perm {role}", dept=dept, role=role, active=active,
        )

    def add_ticket(self, status="reported", officer=None, citizen=None, category="Roads & Potholes"):
        ticket_id = str(uuid.uuid4())
        self.tickets.append(ticket_id)
        self.sql(
            "INSERT INTO tickets (id, citizen_id, latitude, longitude, location_source, category, severity, "
            "description, status, assigned_officer_id, processing_state, priority_score) "
            "VALUES (:id, :cid, :lat, :lng, 'gps', :cat, 'medium', 'perm test', :status, :officer, 'completed', 2)",
            id=ticket_id, cid=citizen, lat=INSIDE[0], lng=INSIDE[1], cat=category,
            status=status, officer=officer,
        )
        return ticket_id

    def headers(self, actor, **kw):
        return {} if actor == "anon" else bearer(self.ids[actor], **kw)

    def sql(self, statement, **params):
        with self.engine.begin() as conn:
            result = conn.execute(text(statement), params)
            return result.fetchall() if result.returns_rows else []

    def close(self):
        """Remove what this world made; a shared dev database stays as it was."""
        ids = list(self.ids.values()) + self.extra
        mine = {"ids": ids}
        for statement in (
            "DELETE FROM tickets WHERE id::text = ANY(:tickets) OR citizen_id::text = ANY(:ids)",
            "DELETE FROM staff_requests WHERE user_id::text = ANY(:ids)",
            "DELETE FROM phone_verifications WHERE citizen_id::text = ANY(:ids)",
            "DELETE FROM audit_logs WHERE user_id::text = ANY(:ids) OR record_id::text = ANY(:tickets)",
            "DELETE FROM officers WHERE id::text = ANY(:ids)",
            "DELETE FROM citizens WHERE id::text = ANY(:ids)",
        ):
            self.sql(statement, tickets=self.tickets, **mine)
        self.engine.dispose()
