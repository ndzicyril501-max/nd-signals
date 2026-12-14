import threading
import time
from datetime import datetime

from sqlmodel import Session, select

from app.alerts import advance_stage
from app.config import AT_ENTRY_TOL_PCT
from app.models import Signal
from app.scanner.bybit import get_all_tickers
from app.scanner.smc import location

_lock = threading.Lock()
_last_refresh = 0.0


def refresh_open_signals(session: Session) -> int:
    """Follows every active signal on the live exchange price, using the full
    (unfiltered) ticker list -- a published setup keeps being followed after
    its pair leaves the scan universe.

    1. Stage: computed from the live price against the signal's frozen zone
       and entry (spec section 9) and moved forward in place -- near zone ->
       in zone -> at fib entry. Never backwards.
    2. Auto-close: Sell has SL above entry and TP3 below, Buy the mirror. If
       one price is past both (a gap), SL wins. TP1/TP2 are recorded by the
       user.

    Returns how many signals were closed this pass.
    """
    global _last_refresh
    with _lock:
        open_signals = session.exec(select(Signal).where(Signal.status == "active")).all()
        _last_refresh = time.time()
        if not open_signals:
            return 0

        price_by_symbol = {t["symbol"]: float(t["lastPrice"]) for t in get_all_tickers() if t.get("lastPrice")}

        closed = 0
        now = datetime.utcnow()
        for s in open_signals:
            price = price_by_symbol.get(s.symbol)
            if price is None:
                continue
            s.last_price = price
            s.last_checked_at = now

            in_zone, at_entry, dist, stage = location(s.side, price, s.zone_low, s.zone_high, s.entry,
                                                      AT_ENTRY_TOL_PCT)
            if s.phase == "near" and stage == "near":
                s.distance_pct = dist  # still approaching: keep the distance current
            advance_stage(session, s, {"stage": stage, "in_zone": in_zone, "at_entry": at_entry,
                                       "distance_pct": dist})

            is_sell = s.side == "sell"
            hit_sl = price >= s.sl if is_sell else price <= s.sl
            hit_tp3 = price <= s.tp3 if is_sell else price >= s.tp3
            if hit_sl or hit_tp3:
                s.status = "hit_sl" if hit_sl else "hit_tp3"
                s.outcome_by = "auto"
                s.closed_at = now
                s.closed_price = price
                closed += 1
            session.add(s)

        session.commit()
        return closed


def refresh_if_stale(session: Session, max_age_sec: float = 15) -> None:
    """Called when the app reads signals, so stages and prices stay live
    between the 5-minute scans. Throttled to one ticker fetch per
    `max_age_sec`; a failure here must never break the read."""
    if time.time() - _last_refresh < max_age_sec:
        return
    try:
        refresh_open_signals(session)
    except Exception as e:
        print(f"[WARN] live refresh failed: {e}")
