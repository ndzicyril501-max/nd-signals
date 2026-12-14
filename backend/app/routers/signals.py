from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, select

from app.auth import require_api_key
from app.db import get_session
from app.models import Signal
from app.position_tracker import refresh_if_stale
from app.schemas import OutcomeUpdate, SignalDetail, SignalListItem, TakenUpdate

router = APIRouter(dependencies=[Depends(require_api_key)])


@router.get("/signals", response_model=List[SignalListItem])
def list_signals(limit: int = Query(default=50, le=200),
                  min_score: Optional[int] = None,
                  active: Optional[bool] = None,
                  side: Optional[str] = Query(default=None, pattern="^(buy|sell)$"),
                  taken: Optional[bool] = None,
                  session: Session = Depends(get_session)):
    """`active=true` -> open signals; `active=false` -> settled ones.
    `side` filters Buy/Sell, `taken` filters on the user's taken flag.
    Live prices/stages of active signals are refreshed first (throttled)."""
    if active is not False:
        refresh_if_stale(session)
    stmt = select(Signal).order_by(Signal.created_at.desc())
    if min_score is not None:
        stmt = stmt.where(Signal.score >= min_score)
    if active is True:
        stmt = stmt.where(Signal.status == "active")
    elif active is False:
        stmt = stmt.where(Signal.status != "active")
    if side:
        stmt = stmt.where(Signal.side == side)
    if taken is not None:
        stmt = stmt.where(Signal.taken == taken)
    return session.exec(stmt.limit(limit)).all()


def _get_or_404(session: Session, signal_id: int) -> Signal:
    signal = session.get(Signal, signal_id)
    if signal is None:
        raise HTTPException(status_code=404, detail="signal not found")
    return signal


@router.get("/signals/{signal_id}", response_model=SignalDetail)
def get_signal(signal_id: int, session: Session = Depends(get_session)):
    refresh_if_stale(session)
    return SignalDetail.from_signal(_get_or_404(session, signal_id))


@router.post("/signals/{signal_id}/taken", response_model=SignalDetail)
def set_taken(signal_id: int, body: TakenUpdate, session: Session = Depends(get_session)):
    """Spec section 10: the user marks a signal as taken (or un-marks it)."""
    s = _get_or_404(session, signal_id)
    s.taken = body.taken
    s.taken_at = datetime.utcnow() if body.taken else None
    session.add(s)
    session.commit()
    session.refresh(s)
    return SignalDetail.from_signal(s)


@router.post("/signals/{signal_id}/outcome", response_model=SignalDetail)
def set_outcome(signal_id: int, body: OutcomeUpdate, session: Session = Depends(get_session)):
    """Spec section 10: record the outcome -- TP1, TP2, TP3 or SL. Recording
    an outcome settles the signal; `outcome: null` re-opens it."""
    s = _get_or_404(session, signal_id)
    if body.outcome is None:
        s.status, s.outcome_by, s.closed_at, s.closed_price = "active", None, None, None
    else:
        level = {"tp1": s.tp1, "tp2": s.tp2, "tp3": s.tp3, "sl": s.sl}[body.outcome]
        s.status = f"hit_{body.outcome}"
        s.outcome_by = "user"
        s.closed_at = datetime.utcnow()
        s.closed_price = body.price if body.price is not None else level
    session.add(s)
    session.commit()
    session.refresh(s)
    return SignalDetail.from_signal(s)
