from typing import Dict, List, Optional

from pydantic import BaseModel


class WardScore(BaseModel):
    id: str
    name: str
    #: None means there are too few reports to score.
    uhs_score: Optional[float]
    total: int
    open: int
    fixed: int
    overdue: int
    civic_body: Optional[str] = None
    helplines: List[str] = []
    note: Optional[str] = None


class WardSummary(BaseModel):
    name: str
    uhs_score: Optional[float]


class TrendingCategory(BaseModel):
    category: str
    count: int


class CityPulseResponse(BaseModel):
    wards: List[WardSummary]
    critical_wards: int
    trending_categories: List[TrendingCategory]
    pulse_alerts: List[str]
    score_explanation: str


class CitySummaryResponse(BaseModel):
    total: int
    open: int
    fixed: int
    verified: int
    confirmed: int
    overdue: int
    high_priority_open: int
    busiest_category: Optional[str]
    median_dispatch_minutes: Optional[float]
    by_status: Dict[str, int]
