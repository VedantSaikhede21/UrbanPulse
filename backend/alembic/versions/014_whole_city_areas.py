"""cover the whole city

The wards table held three rectangles, so reports from Vashi, Airoli, Panvel
and most other nodes were refused.

Revision ID: 014
Revises: 013
Create Date: 2026-12-27
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '014'
down_revision: Union[str, Sequence[str], None] = '013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# name, lon_min, lat_min, lon_max, lat_max (same as app.city.WARDS)
AREAS = [
    ('Airoli & Digha', 72.9750, 19.1400, 73.0400, 19.1900),
    ('Ghansoli & Mahape', 72.9750, 19.1100, 73.0400, 19.1400),
    ('Kopar Khairane', 72.9750, 19.0900, 73.0400, 19.1100),
    ('Vashi & Turbhe', 72.9750, 19.0550, 73.0400, 19.0900),
    ('Nerul & Seawoods', 72.9850, 18.9950, 73.0300, 19.0550),
    ('CBD Belapur', 73.0300, 18.9950, 73.0500, 19.0550),
    ('Kharghar', 73.0500, 19.0100, 73.0880, 19.0680),
    ('Taloja', 73.0700, 19.0680, 73.1450, 19.1100),
    ('Kalamboli & Kamothe', 73.0880, 19.0050, 73.1450, 19.0680),
    ('Panvel & Karanjade', 73.0880, 18.9650, 73.1450, 19.0050),
]
OLD_AREAS = [
    ('Kharghar', 73.0400, 19.0250, 73.0850, 19.0650),
    ('Vashi & Nerul', 72.9900, 19.0250, 73.0400, 19.0650),
    ('Taloja & Karanjade', 73.0400, 18.9850, 73.0850, 19.0250),
]


def _replace_areas(areas) -> None:
    op.execute('DELETE FROM wards')
    for name, lon_min, lat_min, lon_max, lat_max in areas:
        op.execute(
            sa.text(
                'INSERT INTO wards (name, uhs_score, boundary) VALUES '
                '(:n, 100, ST_MakeEnvelope(:a, :b, :c, :d, 4326))'
            ).bindparams(n=name, a=lon_min, b=lat_min, c=lon_max, d=lat_max)
        )


def upgrade() -> None:
    _replace_areas(AREAS)


def downgrade() -> None:
    _replace_areas(OLD_AREAS)
