from datetime import datetime
from typing import Optional

from sqlmodel import SQLModel, Field


class Signal(SQLModel, table=True):
    """One published setup (spec section 9). Exactly one row per setup:
    side + pair + timeframe + zone, captured in `setup_key`. Entry, SL, TPs
    and zone are frozen at publish time; only the stage moves (forward)."""

    id: Optional[int] = Field(default=None, primary_key=True)
    setup_key: str = Field(unique=True, index=True)   # "sell:BTCUSDT:4H:<zoneLow>:<zoneHigh>"
    side: str = Field(index=True)                     # "sell" | "buy"
    symbol: str = Field(index=True)
    exchange: str
    timeframe: str
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    stage_updated_at: datetime = Field(default_factory=datetime.utcnow)

    # Stage -- the only part that changes after publishing (forward only)
    phase: str                       # "near" | "in_zone" | "at_entry"
    at_entry: bool
    in_zone: bool
    distance_pct: float

    score: int
    rr: float
    risk: float
    trend: int

    price_at_scan: float
    entry: float
    entry_method: str
    zone_low: float
    zone_high: float
    sl: float
    tp1: float
    tp2: float
    tp3: float

    fib_levels_json: str             # {ratio: price}
    flags_json: str                  # {"price at zone (+2)": true, ...}

    # 24h ticker context at publish time
    pct24h: float
    vol24h: float
    funding_rate: float
    move24h: float
    label: str                       # "impulsive_move" | "top_gainer" | "top_loser"

    notified: bool = False

    # Outcome. "active" until settled; then hit_tp1 | hit_tp2 | hit_tp3 | hit_sl.
    # outcome_by = "auto" when the tracker saw price cross SL/TP3, "user"
    # when the user recorded the outcome themselves.
    status: str = Field(default="active", index=True)
    outcome_by: Optional[str] = None
    closed_at: Optional[datetime] = None
    closed_price: Optional[float] = None

    # User trade management (spec section 10)
    taken: bool = Field(default=False, index=True)
    taken_at: Optional[datetime] = None

    last_price: Optional[float] = None
    last_checked_at: Optional[datetime] = None


class ScanRun(SQLModel, table=True):
    """Singleton row (id always 1) recording when the most recent scan pass
    started -- lets the app show a real "last scanned Xm ago" / countdown
    instead of a client-side timer with no anchor to reality."""

    id: Optional[int] = Field(default=1, primary_key=True)
    started_at: datetime = Field(default_factory=datetime.utcnow)


class DeviceToken(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    expo_push_token: str = Field(unique=True, index=True)
    platform: str                    # "ios" | "android"
    label: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    last_seen_at: datetime = Field(default_factory=datetime.utcnow)


class WebPushSubscription(SQLModel, table=True):
    """A browser's PushSubscription (desktop PWA) -- the Web Push analogue of
    DeviceToken. expo-notifications does not support the web platform at
    all, so this is delivered via pywebpush + VAPID instead of Expo's push
    service, entirely separate from the mobile path."""

    id: Optional[int] = Field(default=None, primary_key=True)
    endpoint: str = Field(unique=True, index=True)
    p256dh: str
    auth: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    last_seen_at: datetime = Field(default_factory=datetime.utcnow)
