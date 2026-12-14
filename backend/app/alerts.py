import json
from datetime import datetime

from sqlmodel import Session, select

from app.config import EXCHANGE
from app.models import Signal
from app.notifications import send_expo_push, send_web_push

STAGE_ORDER = {"near": 0, "in_zone": 1, "at_entry": 2}


def setup_key(side: str, symbol: str, tf_label: str, zone_low: float, zone_high: float) -> str:
    """Spec section 9: a setup is identified by side + pair + timeframe + zone."""
    return f"{side}:{symbol}:{tf_label}:{zone_low!r}:{zone_high!r}"


def _notify(session: Session, signal: Signal, is_update: bool) -> bool:
    """Push to every registered device -- mobile via Expo, browser via Web
    Push. Returns False only on a real transport failure on either channel."""
    expo_ok = send_expo_push(session, signal, is_update)
    web_ok = send_web_push(session, signal, is_update)
    return expo_ok and web_ok


def publish_signal(session: Session, key: str, tf_label: str, pair: dict, setup: dict) -> Signal:
    """Record a brand-new setup as a signal and push it."""
    signal = Signal(
        setup_key=key,
        side=setup["side"],
        symbol=pair["symbol"],
        exchange=EXCHANGE,
        timeframe=tf_label,
        phase=setup["stage"],
        at_entry=setup["at_entry"],
        in_zone=setup["in_zone"],
        distance_pct=setup["distance_pct"],
        score=setup["score"],
        rr=setup["rr"],
        risk=setup["risk"],
        trend=setup["trend"],
        price_at_scan=setup["price"],
        entry=setup["entry"],
        entry_method=setup["entry_method"],
        zone_low=setup["zone_low"],
        zone_high=setup["zone_high"],
        sl=setup["sl"],
        tp1=setup["tp1"],
        tp2=setup["tp2"],
        tp3=setup["tp3"],
        fib_levels_json=json.dumps(setup["fib_levels"]),
        flags_json=json.dumps(setup["flags"]),
        pct24h=pair["pct24h"],
        vol24h=pair["vol24h"],
        funding_rate=pair["fundingRate"],
        move24h=pair["move24h"],
        label=pair["label"],
        last_price=setup["price"],
        last_checked_at=datetime.utcnow(),
    )
    session.add(signal)
    session.commit()
    session.refresh(signal)

    signal.notified = _notify(session, signal, is_update=False)
    session.add(signal)
    session.commit()
    return signal


def advance_stage(session: Session, signal: Signal, setup: dict) -> bool:
    """Move a published signal to a later stage, in place. Stages only ever
    move forward; entry/SL/TPs/zone are never touched. Returns True if the
    stage changed."""
    if STAGE_ORDER[setup["stage"]] <= STAGE_ORDER[signal.phase]:
        return False
    signal.phase = setup["stage"]
    signal.at_entry = setup["at_entry"]
    signal.in_zone = setup["in_zone"]
    signal.distance_pct = setup["distance_pct"]
    signal.stage_updated_at = datetime.utcnow()
    session.add(signal)
    session.commit()
    session.refresh(signal)
    _notify(session, signal, is_update=True)
    return True


def retry_unnotified(session: Session) -> int:
    """A failed push must not silently mute a signal: re-send any still-active
    signal whose first push failed. Returns how many are now delivered."""
    pending = session.exec(select(Signal).where(Signal.status == "active", Signal.notified == False)).all()  # noqa: E712
    ok = 0
    for s in pending:
        if _notify(session, s, is_update=False):
            s.notified = True
            session.add(s)
            ok += 1
    session.commit()
    return ok
