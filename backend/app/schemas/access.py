from typing import Literal, Optional

from pydantic import BaseModel


class StaffRequestCreate(BaseModel):
    name: str
    department: str
    reason: Optional[str] = None


class StaffRequestDecision(BaseModel):
    status: Literal["approved", "rejected"]
    role: Optional[str] = None
    department: Optional[str] = None


class StaffRequestOut(BaseModel):
    id: str
    user_id: str
    name: str
    email: Optional[str] = None
    department: str
    reason: Optional[str] = None
    status: str
    created_at: Optional[str] = None
    decided_at: Optional[str] = None


class RoutingUpdate(BaseModel):
    department_by_category: dict[str, str]


class RoutingOut(BaseModel):
    department_by_category: dict[str, str]
    departments: list[str]
