from collections import defaultdict
from typing import List, Optional

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from app.auth import require_api_key
from app.db import get_session
from app.models import ScanRun, Signal

router = APIRouter(dependencies=[Depends(require_api_key)])

WIN_STATUSES = ("hit_tp1", "hit_tp2", "hit_tp3")


def _r_value(s: Signal) -> float:
    """R multiple of a settled signal: a TP banks its distance from entry in
    units of the planned risk (|SL - entry|); SL is exactly -1R."""
    if s.status == "hit_sl":
        return -1.0
    level = {"hit_tp1": s.tp1, "hit_tp2": s.tp2, "hit_tp3": s.tp3}.get(s.status)
    if level is None or s.risk <= 0:
        return 0.0
    return abs(level - s.entry) / s.risk


def _is_win(s: Signal) -> bool:
    return s.status in WIN_STATUSES


def _settled(session: Session, taken_only: bool) -> List[Signal]:
    stmt = select(Signal).where(Signal.status != "active").order_by(Signal.closed_at)
    if taken_only:
        stmt = stmt.where(Signal.taken == True)  # noqa: E712
    return session.exec(stmt).all()


def _bucket(rows: List[Signal]) -> dict:
    return {
        "n": len(rows),
        "win_pct": round(sum(1 for r in rows if _is_win(r)) / len(rows) * 100, 1) if rows else 0.0,
        "net_r": round(sum(_r_value(r) for r in rows), 2),
    }


@router.get("/stats/summary")
def stats_summary(taken_only: bool = False, session: Session = Depends(get_session)):
    stmt = select(Signal).where(Signal.status == "active")
    if taken_only:
        stmt = stmt.where(Signal.taken == True)  # noqa: E712
    active = session.exec(stmt).all()
    done = _settled(session, taken_only)

    return {
        "active_count": len(active),
        "taken_count": sum(1 for s in active if s.taken),
        "avg_score": round(sum(s.score for s in active) / len(active), 1) if active else 0.0,
        "done_count": len(done),
        "win_rate_pct": round(sum(1 for s in done if _is_win(s)) / len(done) * 100, 1) if done else 0.0,
        "net_r": round(sum(_r_value(s) for s in done), 1),
    }


@router.get("/scan-status")
def scan_status(session: Session = Depends(get_session)):
    run = session.get(ScanRun, 1)
    return {"last_started_at": run.started_at if run else None}


@router.get("/stats/performance")
def stats_performance(limit: int = 30, taken_only: bool = False, session: Session = Depends(get_session)):
    done = _settled(session, taken_only)

    wins = [s for s in done if _is_win(s)]
    losses = [s for s in done if s.status == "hit_sl"]
    win_sum = sum(_r_value(s) for s in wins)
    loss_sum = sum(_r_value(s) for s in losses)  # negative

    equity_curve = []
    cumulative = peak = max_drawdown = 0.0
    best_streak = current_streak = 0
    for s in done:
        cumulative += _r_value(s)
        equity_curve.append({"closed_at": s.closed_at, "cumulative_r": round(cumulative, 2)})
        peak = max(peak, cumulative)
        max_drawdown = min(max_drawdown, cumulative - peak)
        if _is_win(s):
            current_streak += 1
            best_streak = max(best_streak, current_streak)
        else:
            current_streak = 0

    def grouped(attr: str) -> dict:
        g: dict = defaultdict(list)
        for s in done:
            g[getattr(s, attr)].append(s)
        return g

    by_score = grouped("score")
    by_tf = grouped("timeframe")
    by_side = grouped("side")
    by_outcome = {k: sum(1 for s in done if s.status == f"hit_{k}") for k in ("tp1", "tp2", "tp3", "sl")}

    return {
        "win_count": len(wins),
        "loss_count": len(losses),
        "win_rate_pct": round(len(wins) / len(done) * 100, 1) if done else 0.0,
        "net_r": round(win_sum + loss_sum, 2),
        "avg_win_r": round(win_sum / len(wins), 2) if wins else 0.0,
        "avg_loss_r": round(loss_sum / len(losses), 2) if losses else 0.0,
        "profit_factor": round(win_sum / abs(loss_sum), 2) if loss_sum != 0 else round(win_sum, 2),
        "best_streak": best_streak,
        "max_drawdown_r": round(max_drawdown, 2),
        "equity_curve": equity_curve,
        "outcome_counts": by_outcome,
        "win_rate_by_score": [
            {"score": score, **_bucket(rows)} for score, rows in sorted(by_score.items(), reverse=True)
        ],
        "by_timeframe": [{"timeframe": tf, **_bucket(rows)} for tf, rows in sorted(by_tf.items())],
        "by_side": [{"side": side, **_bucket(rows)} for side, rows in sorted(by_side.items())],
        "closed_log": [
            {
                "id": s.id,
                "side": s.side,
                "symbol": s.symbol,
                "timeframe": s.timeframe,
                "closed_at": s.closed_at,
                "closed_price": s.closed_price,
                "r": round(_r_value(s), 2),
                "outcome": s.status.replace("hit_", "").upper(),   # TP1 | TP2 | TP3 | SL
                "outcome_by": s.outcome_by,
                "taken": s.taken,
            }
            for s in reversed(done[-limit:])
        ],
    }
