# ============ SMC "SWING ORDER BLOCK" STRATEGY (Sell + mirrored Buy) ============
#
# Order block detection is a Python port of the "Swing Order Blocks" logic from
# LuxAlgo's "Smart Money Concepts (SMC)" indicator, open-source under
# CC BY-NC-SA 4.0 (non-commercial use only):
# https://www.tradingview.com/script/CnB3fSph-Smart-Money-Concepts-SMC-LuxAlgo/
#
# Spec sections referenced below (§3-§8) are from the strategy specification
# this module implements. Every number lives in app/config.py.

from app.config import (
    ATR_PERIOD, FIB_LEVELS, KLINE_LIMIT, OB_FIB_RATIO, OB_SWING_LENGTH,
    SL_ATR_MULT, TP1_PCT, TP2_PCT,
)
from app.scanner.bybit import get_klines


# ---------------------------------------------------------------- §4 ATR ----

def compute_true_range(bars):
    n = len(bars)
    tr = [None] * n  # bar 0 has no TR
    for i in range(1, n):
        h, l, pc = bars[i]["high"], bars[i]["low"], bars[i - 1]["close"]
        tr[i] = max(h - l, abs(h - pc), abs(l - pc))
    return tr


def compute_atr_rma(bars, period=ATR_PERIOD):
    """Wilder's RMA: ATR[period] = mean(TR[1..period]); then
    ATR[i] = (ATR[i-1]*(period-1) + TR[i]) / period. Undefined before `period`."""
    n = len(bars)
    tr = compute_true_range(bars)
    atr = [None] * n
    if n <= period:
        return atr
    prev = sum(tr[1:period + 1]) / period
    atr[period] = prev
    for i in range(period + 1, n):
        prev = (prev * (period - 1) + tr[i]) / period
        atr[i] = prev
    return atr


# --------------------------------------------------------------- §5 swings --

def compute_swings(bars, length):
    """LuxAlgo swings(len). Returns (tops, btms): per bar, the swing price
    confirmed AT that bar (belonging to bar i-length), else None."""
    n = len(bars)
    tops = [None] * n
    btms = [None] * n
    os_state = 0
    for i in range(length, n):
        window = bars[i - length + 1:i + 1]
        upper = max(b["high"] for b in window)
        lower = min(b["low"] for b in window)
        h_ago = bars[i - length]["high"]
        l_ago = bars[i - length]["low"]

        prev = os_state
        if h_ago > upper:
            os_state = 0
        elif l_ago < lower:
            os_state = 1

        if os_state == 0 and prev != 0:
            tops[i] = h_ago
        if os_state == 1 and prev != 1:
            btms[i] = l_ago
    return tops, btms


# --------------------------------------------- §6 structure + order blocks --

def _ob_search(bars, atr, loc_idx, current_idx, use_max):
    """Bars i-1 down to loc_idx+1, newest first, skipping bars with no ATR or
    with range >= 2*ATR. Picks the highest high (use_max) or lowest low; on
    ties the OLDER bar wins (>= / <= while walking backwards in time)."""
    best_val = None
    best_idx = None
    for j in range(current_idx - 1, loc_idx, -1):
        a = atr[j]
        if a is None:
            continue
        if (bars[j]["high"] - bars[j]["low"]) >= 2 * a:
            continue
        val = bars[j]["high"] if use_max else bars[j]["low"]
        if best_val is None or (use_max and val >= best_val) or (not use_max and val <= best_val):
            best_val = val
            best_idx = j
    if best_idx is None:
        return None
    return {"top": bars[best_idx]["high"], "bottom": bars[best_idx]["low"], "idx": best_idx}


def structure_and_obs(bars, atr, length=OB_SWING_LENGTH):
    """Replay §6 bar by bar over CLOSED candles. Returns trend, last swing
    high/low and the active (unmitigated) OB lists, newest first."""
    tops, btms = compute_swings(bars, length)

    top_y = top_x = btm_y = btm_x = None
    top_cross = btm_cross = True
    trend = 0
    bull_obs, bear_obs = [], []

    for i in range(len(bars)):
        c = bars[i]["close"]
        pc = bars[i - 1]["close"] if i > 0 else None

        if tops[i] is not None:
            top_y, top_x, top_cross = tops[i], i - length, True
        if btms[i] is not None:
            btm_y, btm_x, btm_cross = btms[i], i - length, True

        if top_y is not None and top_cross and pc is not None and pc <= top_y < c:
            ob = _ob_search(bars, atr, top_x, i, use_max=False)
            if ob:
                bull_obs.insert(0, ob)
            top_cross = False
            trend = 1

        if btm_y is not None and btm_cross and pc is not None and pc >= btm_y > c:
            ob = _ob_search(bars, atr, btm_x, i, use_max=True)
            if ob:
                bear_obs.insert(0, ob)
            btm_cross = False
            trend = -1

        bull_obs = [b for b in bull_obs if c >= b["bottom"]]
        bear_obs = [b for b in bear_obs if c <= b["top"]]

    return {"trend": trend, "top_y": top_y, "btm_y": btm_y,
            "bull_obs": bull_obs, "bear_obs": bear_obs}


# -------------------------------------------------------- §7 / §8 setups ----

def _fib_ladder(zone_low, zone_high, side):
    """Display-only ladder inside the OB, measured from the edge price reaches
    first: bottom->top for a Sell (rally into a bearish OB), top->bottom for a
    Buy (drop into a bullish OB). 0.5 is the entry either way."""
    h = zone_high - zone_low
    if side == "sell":
        return {str(r): round(zone_low + h * r, 8) for r in FIB_LEVELS}
    return {str(r): round(zone_high - h * r, 8) for r in FIB_LEVELS}


def _location(side, price, zone_low, zone_high, entry, at_entry_tol_pct):
    """§9: in-zone, at-entry and distance-to-zone (0 inside the zone)."""
    in_zone = zone_low <= price <= zone_high
    at_entry = abs(entry - price) / price <= at_entry_tol_pct / 100
    if in_zone:
        dist = 0.0
    elif side == "sell":
        dist = ((zone_low - price) / price * 100) if price < zone_low else ((price - zone_high) / zone_high * 100)
    else:
        dist = ((price - zone_high) / price * 100) if price > zone_high else ((zone_low - price) / zone_low * 100)
    stage = "at_entry" if at_entry else ("in_zone" if in_zone else "near")
    return in_zone, at_entry, dist, stage


def sell_setup(bars, atr, state, price, at_entry_tol_pct):
    """§7. Returns a setup dict or {"valid": False, "reason": ...}."""
    if not state["bear_obs"]:
        return {"valid": False, "reason": "no_ob"}
    ob = state["bear_obs"][0]
    zl, zh = ob["bottom"], ob["top"]
    if price > zh * 1.02:
        return {"valid": False, "reason": "invalidated"}

    a = atr[-1] if atr[-1] is not None else (zh - zl)
    entry = zl + OB_FIB_RATIO * (zh - zl)

    recent_high = max(zh, max(b["high"] for b in bars[ob["idx"]:]))
    sl = recent_high + SL_ATR_MULT * a
    if sl - entry <= 0:
        return {"valid": False, "reason": "degenerate"}

    target = state["btm_y"]
    if target is None or target >= entry:
        target = entry * 0.85
    rng = entry - target
    tp1 = entry - TP1_PCT * rng
    tp2 = entry - TP2_PCT * rng
    tp3 = target
    rr = (entry - tp3) / (sl - entry)

    flags = {
        "price at zone (+2)": price >= zl * 0.98,
        "tight OB (+1)": (zh - zl) / zh < 0.08,
        "room to target (+1)": rng / entry > 0.15,
        "trend agrees (+1)": state["trend"] == -1,
    }
    return _finish("sell", bars, ob, zl, zh, entry, sl, tp1, tp2, tp3, rr, flags, price,
                   state, at_entry_tol_pct)


def buy_setup(bars, atr, state, price, at_entry_tol_pct):
    """§8, the exact mirror of sell_setup."""
    if not state["bull_obs"]:
        return {"valid": False, "reason": "no_ob"}
    ob = state["bull_obs"][0]
    zl, zh = ob["bottom"], ob["top"]
    if price < zl * 0.98:
        return {"valid": False, "reason": "invalidated"}

    a = atr[-1] if atr[-1] is not None else (zh - zl)
    entry = zh - OB_FIB_RATIO * (zh - zl)

    recent_low = min(zl, min(b["low"] for b in bars[ob["idx"]:]))
    sl = recent_low - SL_ATR_MULT * a
    if entry - sl <= 0:
        return {"valid": False, "reason": "degenerate"}

    target = state["top_y"]
    if target is None or target <= entry:
        target = entry * 1.15
    rng = target - entry
    tp1 = entry + TP1_PCT * rng
    tp2 = entry + TP2_PCT * rng
    tp3 = target
    rr = (tp3 - entry) / (entry - sl)

    flags = {
        "price at zone (+2)": price <= zh * 1.02,
        "tight OB (+1)": (zh - zl) / zl < 0.08,
        "room to target (+1)": rng / entry > 0.15,
        "trend agrees (+1)": state["trend"] == 1,
    }
    return _finish("buy", bars, ob, zl, zh, entry, sl, tp1, tp2, tp3, rr, flags, price,
                   state, at_entry_tol_pct)


def _finish(side, bars, ob, zl, zh, entry, sl, tp1, tp2, tp3, rr, flags, price, state,
            at_entry_tol_pct):
    score = 5 + sum((2 if k == "price at zone (+2)" else 1) for k, v in flags.items() if v)
    in_zone, at_entry, dist, stage = _location(side, price, zl, zh, entry, at_entry_tol_pct)
    return {
        "valid": True,
        "side": side,
        "price": price,
        "entry": round(entry, 8),
        "entry_method": f"OB mean threshold {OB_FIB_RATIO:.3f}",
        "zone_low": round(zl, 8),
        "zone_high": round(zh, 8),
        "ob_time": bars[ob["idx"]]["time"],
        "sl": round(sl, 8),
        "risk": round(abs(sl - entry), 8),
        "tp1": round(tp1, 8),
        "tp2": round(tp2, 8),
        "tp3": round(tp3, 8),
        "rr": round(rr, 2),
        "score": min(score, 10),
        "flags": flags,
        "trend": state["trend"],
        "fib_levels": _fib_ladder(zl, zh, side),
        "in_zone": in_zone,
        "at_entry": at_entry,
        "distance_pct": dist,
        "stage": stage,
    }


def analyze_symbol(symbol, side, interval="D", at_entry_tol_pct=0.15):
    """§3: fetch KLINE_LIMIT candles, skip if < ATR_PERIOD+30, use the forming
    candle only as the current price, run all structure on closed candles.
    Returns None when there is not enough history, else a setup dict."""
    all_bars = get_klines(symbol, interval=interval, limit=KLINE_LIMIT)
    if len(all_bars) < ATR_PERIOD + 30:
        return None
    price = all_bars[-1]["close"]
    bars = all_bars[:-1]

    atr = compute_atr_rma(bars, ATR_PERIOD)
    state = structure_and_obs(bars, atr)
    fn = sell_setup if side == "sell" else buy_setup
    return fn(bars, atr, state, price, at_entry_tol_pct)
