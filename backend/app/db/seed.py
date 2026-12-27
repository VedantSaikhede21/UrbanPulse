import os
import random
import uuid
from datetime import datetime, timedelta, timezone
from sqlalchemy import text
from sqlalchemy.orm import Session
from geoalchemy2 import WKTElement
from app.db.session import engine, SessionLocal, Base
from app.db.models import AgentLog, AuditLog, Citizen, Department, Notification, Officer, Ticket, Ward
from app.city import CITY_NAME, WARDS, ward_for_point
from app.db.seed_locations import SEED_LOCATIONS
from app.services.notifications import STATUS_MESSAGES
from app.services.sla import DEFAULT_SLA_MAP
from app.services.storage import get_storage

#: The first seeded resident gets this id, which is the one the local test login
#: hands to citizen@x.demo, so that account has reports to look at.
DEMO_CITIZEN_ID = uuid.uuid5(uuid.NAMESPACE_DNS, "cit")

DEMO_ASSETS = os.path.join(os.path.dirname(__file__), "..", "..", "..", "demo-assets")

# category -> (department, seed location keys, sample complaints)
CATEGORIES = {
    "Roads & Potholes": ("Roads", ("pothole", "road_damage", "airoli", "belapur"), ("Deep pothole next to the bus stop", "Road surface broken after digging work")),
    "Water Leak": ("Water", ("water_leak", "sewage"), ("Water pipe leaking onto the road", "Drain water overflowing on the footpath")),
    "Garbage & Sanitation": ("Sanitation", ("garbage", "dumping"), ("Garbage bin overflowing for two days", "Construction rubble dumped by the roadside")),
    "Streetlight & Electrical": ("Electrical", ("streetlight",), ("Streetlight off along the whole lane", "Loose cable hanging from a light pole")),
    "Signage & Hazards": ("Roads", ("pothole", "streetlight"), ("Missing sign at a school crossing", "Open manhole cover near the market")),
}

# (status, age, past its deadline)
AGES = [
    ("reported", "new", False), ("assigned", "new", False), ("in_progress", "new", False),
    ("needs_review", "new", False), ("resolved", "new", False), ("verified", "new", False),
    ("assigned", "days", True), ("in_progress", "days", True), ("needs_review", "days", True),
    ("verified", "weeks", False), ("resolved", "weeks", False), ("verified", "months", False),
    ("verified", "months", False), ("verified", "months", False), ("reported", "new", False),
    ("in_progress", "weeks", True),
]


def _demo_photo(filename: str):
    path = os.path.join(DEMO_ASSETS, filename)
    if not os.path.exists(path):
        return None
    ext = filename.rsplit(".", 1)[1]
    with open(path, "rb") as fh:
        return get_storage().save_bytes(
            fh.read(), ext, "image/jpeg" if ext == "jpg" else f"image/{ext}", prefix="demo"
        )


def _seed_tickets(db: Session, citizens, departments, officers):
    """96 sample tickets across every area, category and status.

    Ages are relative to now and the random seed is fixed, so a re-run gives the
    same picture.
    """
    rng = random.Random(42)
    now = datetime.now(timezone.utc)
    categories = list(CATEGORIES)
    photos = {
        "Roads & Potholes": (_demo_photo("pothole-before.webp"), _demo_photo("road-repair-after.jpg")),
        "Garbage & Sanitation": (_demo_photo("garbage-dumping.jpg"), None),
        "Streetlight & Electrical": (None, _demo_photo("streetlight-led.jpg")),
    }
    by_area = {w.name: [k for k, v in SEED_LOCATIONS.items() if ward_for_point(v[0], v[1]) == w] for w in WARDS}

    for i in range(96):
        status, age, late = AGES[i % len(AGES)]
        area = WARDS[(i + i // 7) % len(WARDS)]
        category = categories[(i + i // len(categories)) % len(categories)]
        dept, keys, texts = CATEGORIES[category]
        lat, lng, place = SEED_LOCATIONS[rng.choice(by_area[area.name])]
        lon_min, lat_min, lon_max, lat_max = area.bounds
        lat = min(lat_max - 0.001, max(lat_min + 0.001, lat + rng.uniform(-0.006, 0.006)))
        lng = min(lon_max - 0.001, max(lon_min + 0.001, lng + rng.uniform(-0.006, 0.006)))

        sla = timedelta(minutes=DEFAULT_SLA_MAP[category])
        if late:
            hours = {"days": rng.uniform(72, 120), "weeks": rng.uniform(240, 400)}[age]
        else:
            hours = {"new": rng.uniform(0.6, 5), "days": 48, "weeks": rng.uniform(200, 500),
                     "months": rng.uniform(30 * 24, 170 * 24)}[age]
        created = now - timedelta(hours=hours)
        deadline = created + sla
        steps = ["reported"]
        if status != "reported":
            steps.append("assigned")
        if status not in ("reported", "assigned"):
            steps.append("in_progress")
        if status in ("needs_review", "resolved", "verified"):
            steps.append("needs_review" if status == "needs_review" else "resolved")
        if status == "verified":
            steps.append("verified")
        # Events fall inside the ticket's life; closed work finishes before its deadline.
        span = min(timedelta(hours=hours), sla) * 0.8
        times = [created + span * (n / len(steps)) for n in range(len(steps))]

        severity = rng.choice(["low", "medium", "medium", "high"])
        assigned = officers[dept] if status != "reported" else None
        before, after = photos.get(category, (None, None))
        owner = citizens[i % len(citizens)]
        ticket = Ticket(
            citizen_id=owner.id,
            latitude=lat,
            longitude=lng,
            location_source="gps",
            category=category,
            severity=severity,
            description=f"{rng.choice(texts)} near {place}. (Sample report)",
            status=status,
            priority_score={"low": 1, "medium": 2, "high": 3}[severity],
            priority_reason=f"Sample data: {severity} severity.",
            department_id=departments[dept].id,
            assigned_officer_id=assigned.id if assigned else None,
            processing_state="completed",
            original_media_url=before,
            closure_media_url=after if status in ("needs_review", "resolved", "verified") else None,
            verification_reason={
                "verified": "Sample data: marked as checked for this demo.",
                "needs_review": "Sample data: the repair photo needs a person to check it.",
            }.get(status),
            expected_resolution_at=deadline,
            escalated_at=deadline + timedelta(minutes=15) if late else None,
            created_at=created,
            updated_at=times[-1],
        )
        db.add(ticket)
        db.flush()
        if assigned:
            db.add(AgentLog(
                ticket_id=ticket.id, agent_name="Routing Agent", action="Assigned to department",
                reasoning=f"Sample data: sent to {dept}.",
                created_at=created + timedelta(minutes=rng.randint(2, 25)),
            ))
        events = list(zip(steps, times))
        if late:
            events.append(("escalated", ticket.escalated_at))
        for step, at in events:
            db.add(Notification(
                citizen_id=owner.id, ticket_id=ticket.id,
                type="alert" if step == "escalated" else "status" if step in ("resolved", "verified") else "info",
                title=f"{category} · {step.replace('_', ' ')}",
                message=STATUS_MESSAGES[step].format(dept=dept),
                read=now - at > timedelta(days=2),
                created_at=at,
            ))
    db.commit()


def seed_db():
    from app.config import settings
    if settings.ENV != "development":
        raise RuntimeError("seed_db() is destructive and refuses to run outside the development environment")
    print("Initializing database schema...")
    
    # 1. Ensure PostGIS and UUID extensions are enabled
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\";"))
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis;"))
        print("Database extensions configured.")

    # 2. Create tables
    Base.metadata.create_all(bind=engine)
    print("Database tables created.")

    # 3. Create the spatial trigger for location_geom if it doesn't exist
    with engine.begin() as conn:
        conn.execute(text("""
            CREATE OR REPLACE FUNCTION update_ticket_geom()
            RETURNS TRIGGER AS $$
            BEGIN
                NEW.location_geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
        """))
        conn.execute(text("""
            DROP TRIGGER IF EXISTS trigger_update_ticket_geom ON tickets;
        """))
        conn.execute(text("""
            CREATE TRIGGER trigger_update_ticket_geom
            BEFORE INSERT OR UPDATE OF latitude, longitude ON tickets
            FOR EACH ROW
            EXECUTE FUNCTION update_ticket_geom();
        """))
        print("Spatial triggers configured.")

    db: Session = SessionLocal()
    try:
        # Clear existing data to prevent duplicates
        print("Clearing existing data...")
        db.query(AuditLog).delete()
        db.query(Notification).delete()
        db.query(AgentLog).delete()
        db.query(Ticket).delete()
        db.query(Officer).delete()
        db.query(Department).delete()
        db.query(Citizen).delete()
        db.query(Ward).delete()
        db.commit()

        # 4. Seed Wards
        # Ward names and boundaries come from app.city, which is scoped to
        # Navi Mumbai, Maharashtra. These used to be Bengaluru polygons
        # (77.58-77.62 / 12.94-12.98) with invented names like
        # "Market Square" / "Greenfield Suburb".
        print(f"Seeding Wards for {CITY_NAME}...")
        for w in WARDS:
            ward = Ward(
                name=w.name,
                boundary=WKTElement(w.wkt, srid=4326),
            )
            db.add(ward)
        db.commit()

        # 5. Seed Citizens
        print("Seeding Citizens...")
        citizen_alice = Citizen(id=DEMO_CITIZEN_ID, email="alice@example.com", name="Alice Sharma", reputation_score=110)
        citizen_bob = Citizen(email="bob@example.com", name="Bob Fernandes", reputation_score=85)
        citizen_charlie = Citizen(email="charlie@example.com", name="Charlie Patel", reputation_score=150)
        
        # Enough residents that nobody has over ten reports in a day, which the
        # fraud check would flag as spam.
        others = [
            Citizen(email=f"resident{n}@example.com", name=name, reputation_score=100)
            for n, name in enumerate((
                "Deepa Nair", "Eshan Kulkarni", "Fatima Shaikh", "Gaurav Pawar", "Hema Iyer",
                "Imran Ansari", "Jaya Mhatre", "Kiran Bhosale", "Lata Joshi",
            ), start=1)
        ]
        db.add_all([citizen_alice, citizen_bob, citizen_charlie, *others])
        db.commit()

        # 6. Seed Departments and link Officers
        print("Seeding Departments...")
        dept_roads = Department(name="Roads", code="roads", is_active=True)
        dept_water = Department(name="Water", code="water", is_active=True)
        dept_sanitation = Department(name="Sanitation", code="sanitation", is_active=True)
        dept_electrical = Department(name="Electrical", code="electrical", is_active=True)
        db.add_all([dept_roads, dept_water, dept_sanitation, dept_electrical])
        db.commit()

        print("Seeding Officers...")
        # NOTE: `app.auth.deps` takes a staff user's role from THIS table, not
        # from the JWT. Seeding only field officers meant no admin/super_admin
        # row existed, so every admin-only endpoint (notably /api/audit)
        # answered 403 for every user in the deployment.
        officer_dave = Officer(name="Dave Kumar", role="officer", department="Roads", department_id=dept_roads.id, is_active=True)
        officer_elisa = Officer(name="Elisa Roy", role="officer", department="Water", department_id=dept_water.id, is_active=True)
        officer_frank = Officer(name="Frank D'Souza", role="officer", department="Sanitation", department_id=dept_sanitation.id, is_active=True)
        officer_grace = Officer(name="Grace Murthy", role="officer", department="Electrical", department_id=dept_electrical.id, is_active=True)

        # NOTE: `officers.department` carries a CHECK constraint
        # (Roads|Water|Sanitation|Electrical). Admin rows are city-wide, so
        # they are attached to a real department to satisfy it — authorisation
        # reads `role`, not `department`.
        head_roads = Officer(name="Anita Desai", role="dept_head", department="Roads", department_id=dept_roads.id, is_active=True)
        head_water = Officer(name="Rohit Salvi", role="dept_head", department="Water", department_id=dept_water.id, is_active=True)
        city_admin = Officer(name="Meera Iyer", role="admin", department="Roads", is_active=True)
        super_admin = Officer(name="Karthik Rao", role="super_admin", department="Roads", is_active=True)

        db.add_all([
            officer_dave, officer_elisa, officer_frank, officer_grace,
            head_roads, head_water, city_admin, super_admin,
        ])
        db.commit()

        # 7. Seed Tickets
        # Coordinates resolve inside the serviced areas so the ST_Contains join
        # in services/ward_health.py attributes them correctly.
        print("Seeding Tickets...")
        _seed_tickets(
            db,
            [citizen_alice, citizen_bob, citizen_charlie, *others],
            {d.name: d for d in (dept_roads, dept_water, dept_sanitation, dept_electrical)},
            {o.department: o for o in (officer_dave, officer_elisa, officer_frank, officer_grace)},
        )

        print("Database seeded successfully with all initial data models!")
    except Exception as e:
        db.rollback()
        print(f"Error during seeding database: {e}")
        raise e
    finally:
        db.close()

if __name__ == "__main__":
    seed_db()
