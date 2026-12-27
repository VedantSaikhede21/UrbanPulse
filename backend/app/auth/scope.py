"""Which tickets a member of staff may see.

admin and super_admin see the whole city, a dept_head only their own
department. Every ticket endpoint should answer these questions here.
"""
import uuid

from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.db.models import Department, Officer, Ticket

ANONYMOUS_USER_ID = "00000000-0000-0000-0000-000000000000"


def own_department(db: Session, user_id: str) -> str:
    officer = db.query(Officer).filter(Officer.id == uuid.UUID(user_id)).first()
    return officer.department if officer else ""


def department_condition(db: Session, department: str):
    """SQL condition: the ticket belongs to this department.

    A ticket not yet routed counts for the department its category maps to,
    or the one its assigned officer works in.
    """
    from app.services.routing import get_routing_map  # app.services imports this module

    dept_ids = db.query(Department.id).filter(Department.name == department)
    categories = [c for c, d in get_routing_map(db).items() if d == department]
    members = db.query(Officer.id).filter(Officer.department == department)
    return or_(
        Ticket.department_id.in_(dept_ids),
        and_(
            Ticket.department_id.is_(None),
            or_(Ticket.category.in_(categories), Ticket.assigned_officer_id.in_(members)),
        ),
    )


def can_view_ticket(db: Session, role: str, user_id: str, ticket: Ticket) -> bool:
    if user_id == ANONYMOUS_USER_ID:
        return True
    if role == "citizen":
        return ticket.citizen_id is not None and str(ticket.citizen_id) == user_id
    if role == "dept_head":
        condition = department_condition(db, own_department(db, user_id))
        return db.query(Ticket.id).filter(Ticket.id == ticket.id, condition).first() is not None
    return True
