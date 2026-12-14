import json
from datetime import datetime
from typing import Dict, Literal, Optional

from pydantic import BaseModel

from app.models import Signal


class SignalListItem(BaseModel):
    id: int
    side: str
    symbol: str
    exchange: str
    timeframe: str
    score: int
    rr: float
    phase: str
    created_at: datetime
    stage_updated_at: datetime
    status: str
    outcome_by: Optional[str] = None
    taken: bool
    closed_price: Optional[float] = None
    last_price: Optional[float] = None
    entry: float
    sl: float
    tp1: float
    tp2: float
    tp3: float
    zone_low: float
    zone_high: float


class SignalDetail(SignalListItem):
    at_entry: bool
    in_zone: bool
    distance_pct: float

    risk: float
    trend: int
    price_at_scan: float
    entry_method: str

    fib_levels: Dict[str, float]
    flags: Dict[str, bool]

    pct24h: float
    vol24h: float
    funding_rate: float
    move24h: float
    label: str

    notified: bool
    taken_at: Optional[datetime] = None
    closed_at: Optional[datetime] = None
    last_checked_at: Optional[datetime] = None

    @classmethod
    def from_signal(cls, s: Signal) -> "SignalDetail":
        data = s.model_dump()
        data["fib_levels"] = json.loads(s.fib_levels_json)
        data["flags"] = json.loads(s.flags_json)
        return cls(**data)


class TakenUpdate(BaseModel):
    taken: bool


class OutcomeUpdate(BaseModel):
    # None re-opens the signal (clears a user-recorded outcome)
    outcome: Optional[Literal["tp1", "tp2", "tp3", "sl"]] = None
    price: Optional[float] = None
