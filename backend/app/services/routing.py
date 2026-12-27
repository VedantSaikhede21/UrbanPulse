"""Which department handles each category.

Stored in system_settings so an admin can change it without a deploy, with the
launch rules as a fallback. The keys are also the list of valid categories.
"""
from sqlalchemy.orm import Session

from app.db.models import SystemSetting

ROUTING_KEY = "department_by_category"

DEFAULT_ROUTING: dict[str, str] = {
    "Roads & Potholes": "Roads",
    "Water Leak": "Water",
    "Garbage & Sanitation": "Sanitation",
    "Streetlight & Electrical": "Electrical",
    "Signage & Hazards": "Roads",
}
CATEGORIES = tuple(DEFAULT_ROUTING)


def get_routing_map(db: Session) -> dict[str, str]:
    """Return every category with its department."""
    row = db.query(SystemSetting).filter(SystemSetting.key == ROUTING_KEY).first()
    stored = row.value if row and isinstance(row.value, dict) else {}
    return {category: stored.get(category, dept) for category, dept in DEFAULT_ROUTING.items()}


def save_routing_map(db: Session, changes: dict[str, str]) -> dict[str, str]:
    """Merge changes into the stored map and return the result.

    The caller validates categories and departments.
    """
    merged = {**get_routing_map(db), **changes}
    row = db.query(SystemSetting).filter(SystemSetting.key == ROUTING_KEY).first()
    if row:
        row.value = merged
    else:
        db.add(SystemSetting(key=ROUTING_KEY, value=merged))
    db.commit()
    return merged
