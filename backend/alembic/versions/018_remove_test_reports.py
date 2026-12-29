"""Remove 23 old test reports from the live site.

They repeated the same two texts or were typed as a trial, and pulled the city
score down to 2 of 100. A row goes only if both its id and its text match, so
on any other database this does nothing. Rows that belong to a report (agent
steps, notices, messages, supports) go with it.

Revision ID: 018
Revises: 017
"""
import sqlalchemy as sa
from alembic import op

revision = '018'
down_revision = '017'
branch_labels = None
depends_on = None

WATER = (
    '0098e564-e549-4325-91bb-299cb8124b9e',
    '2ab40794-4ed6-4246-88a4-0bfc8a3f631b',
    '067853a0-55db-48d0-b314-f22f4e51fe9d',
    '1d94ba47-ddf8-475a-a1dd-40eb4de939c9',
    '32f6d1d5-e30e-4e07-b82a-cd423c48c501',
    '34bb3339-0742-4ba2-a77b-c4390d52900d',
    '4033103a-575e-4e1f-b29b-e19402ce52f6',
    '5ae52d82-b95d-4b1d-bfa5-993ce5feb9e1',
    '83fb6ac9-ee1d-425d-b00d-6deee5d2250f',
    '98eac40c-f0aa-4514-b8ff-9241d2122917',
    '696ee118-1e82-45db-836f-7ef67cafeead',
    '78f181ff-3082-45b1-b1d9-ea2f82d0cc39',
)
POTHOLE = (
    'de043577-1875-4cea-b1dc-65a5d6efa8b7',
    '45c4feec-6d67-48f0-b327-7e629b277354',
    'cbfb9f53-5b1f-4dbe-bdf3-e5f936180d97',
    'e0a16d4f-a3ba-4849-8a60-b8de09210ea0',
    'e280e126-4af4-47fa-a44c-e215651b2f74',
    'b7c3d090-799f-4403-8638-e7c4b1bdba77',
    '62e0e02e-7b2d-488e-ac1b-ce9d0a3f8d29',
)
TRIALS = {
    '648a8462-cdf0-4780-b5fe-82d22390a131': 'Test report: broken streetligh',
    '88f8bd5f-98de-4265-badc-b2e225fadf38': 'Phone addict',
    'b037c5e4-8eb0-484c-8a65-585531c20ccd': 'Old appliance and cut branches',
    '0c8f385e-541e-485e-900f-329fe86e33e1': 'dsfsa',
}


def upgrade() -> None:
    remove = sa.text('DELETE FROM tickets WHERE id = CAST(:id AS uuid) AND starts_with(description, :text)')
    rows = [(i, 'Water pipeline has been leaking continuously for four days') for i in WATER]
    rows += [(i, 'Large pothole has formed on the') for i in POTHOLE]
    rows += list(TRIALS.items())
    for ticket_id, text in rows:
        op.execute(remove.bindparams(id=ticket_id, text=text))


def downgrade() -> None:
    """Removed reports do not come back."""
