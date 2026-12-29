"""Add 25 sample reports to the live site.

Seven reports are too few for a city score, and leave the map almost empty.
Each text ends with "(Sample report)". They go in only where a report of the
live site exists, so on any other database this does nothing.

Revision ID: 019
Revises: 018
"""
import sqlalchemy as sa
from alembic import op

revision = '019'
down_revision = '018'
branch_labels = None
depends_on = None

LIVE_REPORT = 'b959ef3d-76ab-43e8-8a18-612418d79882'

# type: (name, department, hours until the deadline)
ROAD = ('Roads & Potholes', 'Roads', 24)
WATER = ('Water Leak', 'Water', 8)
GARBAGE = ('Garbage & Sanitation', 'Sanitation', 12)
LIGHT = ('Streetlight & Electrical', 'Electrical', 12)
SIGN = ('Signage & Hazards', 'Roads', 48)

NOTES = {
    'verified': 'Sample data: marked as checked for this demo.',
    'needs_review': 'Sample data: a person needs to check this repair.',
}

# id, latitude, longitude, type, severity, stage, hours since it was sent, text
SAMPLES = (
    ('4c138e7b-27c6-5d5c-999f-aabdbf9f05b2', 19.0403, 73.0659, ROAD, 'high', 'reported', 5,
     'Deep pothole on APJ Abdul Kalam Road, just before Cidco Park. Two scooters braked hard in front of me this morning.'),
    ('2d1e119a-2da8-58d4-b1e4-9dea6c246b9d', 19.03628, 73.06201, SIGN, 'medium', 'assigned', 10,
     'The direction board at Utsav Chowk is bent and turned the wrong way.'),
    ('c16af05e-fe90-5c55-9699-2a79cb8ba8f8', 19.0389, 73.0682, LIGHT, 'medium', 'in_progress', 30,
     'Four streetlights in a row are off on Sector 11 Road. The footpath is completely dark after eight.'),
    ('8bf24f53-0b6e-56c1-b1ae-0b065080c0c4', 19.04125, 73.0695, GARBAGE, 'medium', 'verified', 90,
     'The bin on Gharkul Road is full and the bags are now on the walking path.'),
    ('573ba697-11d9-5e65-bb37-144c40389d66', 19.02639, 73.05827, WATER, 'high', 'verified', 160,
     'Water is coming up through the road near the station and running into the drain.'),
    ('f0121cbf-1311-54c8-9689-b56dd9864ef5', 19.0479, 73.06451, ROAD, 'medium', 'verified', 230,
     'The road was dug up for a cable on Apeejay Road and closed with loose stones only.'),
    ('131f5087-f3ac-59da-9e36-bd0b5857c855', 19.03286, 73.06587, LIGHT, 'low', 'verified', 300,
     'One streetlight on Police Station Road blinks all night.'),
    ('95de3f6d-d80a-51bf-a94d-2282b17eb5f9', 19.0418, 73.07236, SIGN, 'high', 'verified', 350,
     'Drain cover missing on the footpath of Raghunath Road.'),
    ('10d38ff5-7073-56fd-9205-96b4f3e5c8c9', 19.04764, 73.07013, GARBAGE, 'low', 'verified', 410,
     'Dry leaves and cut branches left in a heap beside Sector 20 Park for a week.'),
    ('0f4491ae-0e3b-550d-b587-0d044c9a1834', 19.03561, 73.064, WATER, 'medium', 'resolved', 120,
     'The garden tap at Sector 7 Park has a broken pipe and water runs all day.'),
    ('9ef036ff-c57b-507b-a3a5-e0d033a16302', 19.02881, 73.04082, GARBAGE, 'medium', 'needs_review', 8,
     'Food waste dumped behind Dr. Babasaheb Ambedkar Park. Dogs are pulling it apart.'),
    ('8b254c06-8cd6-51a4-ad85-176229d319ba', 19.01981, 73.04161, ROAD, 'high', 'verified', 140,
     'Broken road edge on Jawaharlal Nehru Marg, right where the buses pull in.'),
    ('bab8196a-744c-5b2b-9bc3-a8b7f3ed1afd', 19.02929, 73.04513, LIGHT, 'medium', 'verified', 220,
     'Streetlight pole leaning over Vasantdada Patil Marg after the wind.'),
    ('8deca06c-5167-57ae-96fb-0d93fffa7346', 19.01726, 73.0447, WATER, 'medium', 'verified', 330,
     'Leaking joint on the pipe along Jagannath Shankarseth Marg. The pavement is always wet.'),
    ('f4bfd85f-3a2e-50b9-9fba-65071ba8fd64', 19.02184, 73.03809, SIGN, 'low', 'verified', 440,
     'The railing by Agroli Lake has a gap wide enough for a small child.'),
    ('927b2529-c18e-58be-ad92-a5c89d5fee3b', 19.0335, 73.0165, WATER, 'medium', 'in_progress', 3,
     'Low water pressure since morning, and there is a wet patch growing on the main road in Nerul.'),
    ('ea1197d0-0005-5d20-9d5d-8010ac9c3266', 19.029, 73.019, ROAD, 'medium', 'verified', 100,
     'Speed breaker in Nerul has worn away on one side, so cars swing across to miss it.'),
    ('2021e12d-bba5-5aef-8378-9811ee0e3c3f', 19.038, 73.02, GARBAGE, 'medium', 'verified', 190,
     'The garbage truck missed our lane in Nerul twice this week.'),
    ('786f49b2-7111-57e4-8668-7bcd15cf3f58', 19.025, 73.017, LIGHT, 'high', 'verified', 280,
     'Open wire box at the foot of a streetlight in Nerul, at the height of a child.'),
    ('088d9825-c295-562c-b34d-248aa6a286d5', 19.041, 73.017, SIGN, 'medium', 'resolved', 150,
     'The zebra crossing outside the market in Nerul has faded. Drivers no longer stop.'),
    ('8c4dce06-61ce-51d2-b805-435748624abf', 19.077, 72.999, ROAD, 'high', 'assigned', 12,
     'A row of potholes on the main road in Vashi, hidden under water since last night.'),
    ('bde9d801-7490-57e6-856d-898d35ad1d5d', 19.07, 73.001, LIGHT, 'medium', 'reported', 40,
     'The whole lane behind the market in Vashi has been dark for two evenings.'),
    ('ba7d2447-d5c7-501a-b04b-8df38ec19412', 19.0735, 72.996, GARBAGE, 'medium', 'verified', 130,
     'Construction rubble left on the footpath in Vashi. People walk on the road instead.'),
    ('1e7972bf-0a97-5d87-a76b-34711b9209aa', 19.08, 73.003, WATER, 'high', 'verified', 240,
     'Burst pipe near the bus stop in Vashi. Water reached the shop doors.'),
    ('c5d0177f-5795-52b2-aec3-a1da5d033360', 19.0665, 72.9985, SIGN, 'low', 'verified', 390,
     'A fallen branch covers the stop sign at a corner in Vashi.'),
)


def upgrade() -> None:
    add = sa.text("""
        INSERT INTO tickets (
            id, latitude, longitude, location_source, category, severity, description, status,
            priority_score, priority_reason, department_id, processing_state, verification_reason,
            created_at, updated_at, expected_resolution_at
        )
        SELECT CAST(:id AS uuid), :lat, :lng, 'gps', :category, :severity, :text, :stage,
               :priority, :reason, (SELECT id FROM departments WHERE name = :department), 'completed', :note,
               now() - make_interval(hours => :age),
               now() - make_interval(hours => :age) + make_interval(mins => :worked),
               now() - make_interval(hours => :age) + make_interval(hours => :limit)
        WHERE EXISTS (SELECT 1 FROM tickets WHERE id = CAST(:live AS uuid))
        ON CONFLICT (id) DO NOTHING
    """)
    for ticket_id, lat, lng, (category, department, limit), severity, stage, age, text in SAMPLES:
        op.execute(add.bindparams(
            sa.bindparam('note', NOTES.get(stage), sa.Text),
            id=ticket_id, lat=lat, lng=lng, category=category, severity=severity, stage=stage,
            text=f'{text} (Sample report)', department=department, age=age, limit=limit, live=LIVE_REPORT,
            priority={'low': 1, 'medium': 2, 'high': 3}[severity], reason=f'Sample data: {severity} severity.',
            # Changed within the deadline, and never in the future.
            worked=0 if stage == 'reported' else int(min(age, limit) * 60 * 0.7),
        ))


def downgrade() -> None:
    remove = sa.text("DELETE FROM tickets WHERE id = CAST(:id AS uuid) AND description LIKE '%(Sample report)'")
    for row in SAMPLES:
        op.execute(remove.bindparams(id=row[0]))
