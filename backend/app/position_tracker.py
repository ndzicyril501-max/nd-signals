from datetime import datetime

from sqlmodel import Session, select

from app.models import Signal
from app.scanner.bybit import get_all_tickers


def refresh_open_signals(session: Session) -> int:
    """Updates the live price of every active signal and auto-closes the ones
    price has settled, using the full (unfiltered) ticker list -- a trade must
    keep being followed after its pair leaves the scan universe.

    Sell: SL above entry, TP3 below. Buy: the mirror. If one price update is
    past both (a gap), SL wins -- the conservative read. TP1/TP2 are not
    auto-closed: partial exits are the user's call, recorded via the
    outcome endpoint.

    Returns how many signals were closed this pass.
    """
    open_signals = session.exec(select(Signal).where(Signal.status == "active")).all()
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
