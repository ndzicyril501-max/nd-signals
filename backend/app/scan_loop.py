import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from sqlmodel import Session, select

from app.alerts import advance_stage, publish_signal, retry_unnotified, setup_key
from app.config import (
    AT_ENTRY_TOL_PCT, MIN_ALERT_SCORE, NEAR_ENTRY_PCT, SCAN_INTERVAL_SEC,
    SCAN_REQUEST_DELAY_SEC, SCAN_WORKERS, TIMEFRAMES,
)
from app.db import engine
from app.models import ScanRun, Signal
from app.position_tracker import refresh_open_signals
from app.scanner.bybit import get_universe
from app.scanner.smc import analyze_symbol


def _analyze(job):
    side, pair, interval, tf_label = job
    try:
        setup = analyze_symbol(pair["symbol"], side, interval=interval, at_entry_tol_pct=AT_ENTRY_TOL_PCT)
        err = None
    except Exception as e:  # network / bad data for one pair must not kill the scan
        setup, err = None, e
    time.sleep(SCAN_REQUEST_DELAY_SEC)
    return job, setup, err


def run_once():
    with Session(engine) as session:
        run = session.get(ScanRun, 1) or ScanRun(id=1)
        run.started_at = datetime.utcnow()
        session.add(run)
        session.commit()

        closed = refresh_open_signals(session)
        if closed:
            print(f"Closed out {closed} signal(s) that hit SL/TP3 since the last scan.")
        resent = retry_unnotified(session)
        if resent:
            print(f"Re-delivered {resent} signal(s) whose first push had failed.")

    universe = get_universe()
    jobs = [(side, pair, interval, tf_label)
            for side in ("sell", "buy")
            for pair in universe[side]
            for interval, tf_label in TIMEFRAMES]
    tf_labels = ", ".join(label for _, label in TIMEFRAMES)
    print(f"[{datetime.now(timezone.utc).isoformat()}] Scanning {len(universe['sell'])} sell-universe + "
          f"{len(universe['buy'])} buy-universe pairs across [{tf_labels}] "
          f"({len(jobs)} checks), min score {MIN_ALERT_SCORE}/10...")

    funnel = {k: 0 for k in ("no_data", "no_ob", "invalidated", "degenerate", "low_score",
                             "too_far", "duplicate", "stage_updated", "published", "errors")}

    with ThreadPoolExecutor(max_workers=SCAN_WORKERS) as pool, Session(engine) as session:
        for (side, pair, _interval, tf_label), setup, err in pool.map(_analyze, jobs):
            symbol = pair["symbol"]
            if err is not None:
                print(f"  {symbol} [{tf_label}] {side}: error -- {err}")
                funnel["errors"] += 1
                continue
            if setup is None:
                funnel["no_data"] += 1
                continue
            if not setup["valid"]:
                funnel[setup["reason"]] += 1
                continue

            key = setup_key(side, symbol, tf_label, setup["zone_low"], setup["zone_high"])
            existing = session.exec(select(Signal).where(Signal.setup_key == key)).first()

            if existing is not None:
                # Already published: never publish again; only move its stage forward.
                if existing.status == "active" and advance_stage(session, existing, setup):
                    funnel["stage_updated"] += 1
                    print(f"  {symbol} [{tf_label}] {side.upper()}: stage -> {existing.phase} (signal {existing.id})")
                else:
                    funnel["duplicate"] += 1
                continue

            if setup["score"] < MIN_ALERT_SCORE:
                funnel["low_score"] += 1
                continue
            if not (setup["in_zone"] or setup["distance_pct"] <= NEAR_ENTRY_PCT):
                funnel["too_far"] += 1
                continue

            signal = publish_signal(session, key, tf_label, pair, setup)
            funnel["published"] += 1
            print(f"  {symbol} [{tf_label}] {side.upper()}: SIGNAL {signal.id} (score {setup['score']}/10, "
                  f"R:R {setup['rr']}, zone {setup['zone_low']}-{setup['zone_high']}, entry {setup['entry']}, "
                  f"{setup['stage']}, notified={signal.notified})")

    print("Scan funnel: " + ", ".join(f"{k}={v}" for k, v in funnel.items()))


def main_loop():
    """Standalone continuous loop -- NOT used by the deployed app (an external
    cron hits /internal/run-scan-now instead, see app/main.py). For running
    the scanner locally: `python -m app.scan_loop`."""
    print("SMC Swing Order Block scanner started.")
    while True:
        try:
            run_once()
        except Exception as e:
            print("[ERROR] scan failed:", e)
        time.sleep(SCAN_INTERVAL_SEC)


if __name__ == "__main__":
    from app.db import init_db
    init_db()
    main_loop()
