import time

import requests

from app.config import BYBIT_BASE, IMPULSIVE_MOVE_PCT, MIN_24H_VOLUME_USD, UNIVERSE_REFRESH_SEC


def get_all_tickers():
    """Pull 24h stats for every linear (USDT-margined) perpetual -- real exchange data."""
    url = f"{BYBIT_BASE}/v5/market/tickers"
    r = requests.get(url, params={"category": "linear"}, timeout=15)
    r.raise_for_status()
    data = r.json()["result"]["list"]
    return data


_universe_cache = {"at": 0.0, "data": None}


def get_universe(min_vol=MIN_24H_VOLUME_USD, impulsive_move_pct=IMPULSIVE_MOVE_PCT,
                 max_age_sec=UNIVERSE_REFRESH_SEC):
    """Spec section 2. Returns {"sell": [...], "buy": [...]}, one row per pair.

    Short universe: green on the day (pct > 0) and still in the upper half of
    its 24h range (position >= 0.5). Long universe: red on the day (pct < 0)
    and in the lower half (position <= 0.5). Pairs are labelled
    "impulsive_move" when the 24h high-low move is >= 10%, else "top_gainer"
    / "top_loser" -- a label only, never a filter.

    Recomputed from fresh 24h tickers at most every `max_age_sec` (5 min).
    """
    now = time.time()
    if _universe_cache["data"] is not None and now - _universe_cache["at"] < max_age_sec:
        return _universe_cache["data"]

    sell, buy = [], []
    for t in get_all_tickers():
        try:
            symbol = t["symbol"]
            if not symbol.endswith("USDT"):
                continue
            vol_usd = float(t["turnover24h"])
            if vol_usd < min_vol:
                continue
            pct = float(t["price24hPcnt"]) * 100
            high = float(t["highPrice24h"])
            low = float(t["lowPrice24h"])
            last = float(t["lastPrice"])
        except (KeyError, ValueError, TypeError):
            continue

        position = (last - low) / (high - low) if high != low else 0.5
        move = (high - low) / low * 100 if low > 0 else 0.0
        row = {
            "symbol": symbol,
            "pct24h": pct,
            "vol24h": vol_usd,
            "lastPrice": last,
            "fundingRate": float(t.get("fundingRate", 0) or 0),
            "move24h": move,
            "position_in_range": position,
        }
        impulsive = move >= impulsive_move_pct
        if pct > 0 and position >= 0.5:
            sell.append({**row, "label": "impulsive_move" if impulsive else "top_gainer"})
        elif pct < 0 and position <= 0.5:
            buy.append({**row, "label": "impulsive_move" if impulsive else "top_loser"})

    sell.sort(key=lambda r: r["pct24h"], reverse=True)
    buy.sort(key=lambda r: r["pct24h"])
    data = {"sell": sell, "buy": buy}
    _universe_cache.update(at=now, data=data)
    return data


def get_klines(symbol, interval="D", limit=120):
    """interval: '60'=1H, '240'=4H, 'D'=1D"""
    url = f"{BYBIT_BASE}/v5/market/kline"
    r = requests.get(url, params={
        "category": "linear",
        "symbol": symbol,
        "interval": interval,
        "limit": limit
    }, timeout=15)
    r.raise_for_status()
    raw = r.json()["result"]["list"]
    # Bybit returns newest-first; flip to oldest-first for easier logic
    bars = []
    for row in reversed(raw):
        bars.append({
            "time": int(row[0]) // 1000,
            "open": float(row[1]),
            "high": float(row[2]),
            "low": float(row[3]),
            "close": float(row[4]),
            "volume": float(row[5]),
        })
    return bars
