"""Reproducible, synthetic OHLCV fixtures. No vendor data or network access."""
from datetime import date, datetime, time, timedelta, timezone
from math import exp, sin
from random import Random

END = date(2026, 12, 17)
HOURS_FROM = date(2025, 1, 2)
DAY = timedelta(days=1)
# The names select the application's asset calendars, not real price histories.
ASSETS = {
    "VOO": ("2010-09-09", 106.0, 0.00034, 0.009, 20),
    # This seed exercises both directions in one week as well as separate daily fills.
    "QQQ": ("1999-03-10", 32.0, 0.00042, 0.014, 35),
    # Opposite signs for the two benchmark bars and multiple fills in one bucket.
    "BTC": ("2014-09-17", 420.0, 0.00115, 0.033, 55),
}


def sessions(start, crypto=False):
    d = date.fromisoformat(start)
    while d <= END:
        # Deliberately simplified calendar. This is a UI and regression fixture.
        if crypto or (d.weekday() < 5 and (d.month, d.day) not in {(1, 1), (7, 4), (12, 25)}):
            yield d
        d += DAY


def noise(rng):
    return sum(rng.random() for _ in range(12)) - 6


def prices(symbol, spec):
    start, last, drift, sigma, seed = spec
    rng = Random(seed)
    crypto = symbol == "BTC"
    for i, d in enumerate(sessions(start, crypto)):
        opening = last if crypto else last * exp(sigma * 0.27 * noise(rng))
        move = drift + sigma * (noise(rng) + 0.115 * sin(i / 15) + 0.054 * sin(i / 60))
        last = opening * exp(move)
        hi = max(opening, last) * (1 + sigma * 0.67 * rng.random())
        lo = min(opening, last) * (1 - sigma * 0.67 * rng.random())
        vol = int((1 + abs(move) / sigma) * (0.5 + rng.random()) * (100_000 if crypto else 9_000_000))
        div = round(last * 0.0023, 6) if not crypto and i and i % 63 == 0 else 0
        yield [d.isoformat(), *[round(x, 6) for x in (opening, hi, lo, last)], vol, div]


def volatility():
    rng = Random(82)
    level = 18.0
    for i, d in enumerate(sessions("1990-01-02")):
        shock = 14 + rng.random() * 8 if rng.random() < 0.013 else 0
        level += 0.11 * (18 + 3 * sin(i / 39) - level) + noise(rng) * 1.18 + shock
        level = min(70.0, max(9.0, level))
        yield [d.isoformat(), round(level, 3)]


def periods(d, crypto):
    # Only used for 2025–26. Interpret market open at 09:30 New York time.
    if crypto:
        start = datetime.combine(d, time.min, timezone.utc)
        return int(start.timestamp()), 24 * 3600
    spring = date(d.year, 3, 8)
    fall = date(d.year, 11, 1)
    spring += (6 - spring.weekday()) * DAY
    fall += (6 - fall.weekday()) * DAY
    hour = 13 if spring <= d < fall else 14
    start = datetime.combine(d, time(hour, 30), timezone.utc)
    return int(start.timestamp()), 6 * 3600 + 1800


def hours(symbol, daily):
    """Split each bar into a bounded path with matching OHLCV at the daily close."""
    rng = Random(320 + len(symbol))
    vix, crypto = symbol == "VIX", symbol == "BTC"
    bars, payouts, missing = [], [], []
    for i, row in enumerate(daily):
        d = date.fromisoformat(row[0])
        if d < HOURS_FROM:
            continue
        start, span = periods(d, crypto)
        count = (span + 3599) // 3600
        if vix:
            left, right = daily[i - 1][1], row[1]
        else:
            _, opening, hi, lo, final, volume, div = row
            if div:
                payouts.append([row[0], div])
            current = opening
            high_at, low_at = rng.sample(range(count), 2)
        for j in range(count):
            t = start + 3600 * j
            end = min(t + 3600, start + span)
            f = (j + 1) / count
            if vix:
                bars.append([t, end, round(left + f * (right - left), 3)])
                continue
            close = final if j + 1 == count else round(max(lo, min(hi,
                opening + f * (final - opening) + (hi - lo) * 0.12 * noise(rng))), 6)
            width = hi - lo
            top = hi if j == high_at else min(hi, max(current, close) + width * 0.12 * rng.random())
            bottom = lo if j == low_at else max(lo, min(current, close) - width * 0.12 * rng.random())
            vol = volume * (j + 1) // count - volume * j // count
            # A known gap exercises the missing-hour warning in the full-range view.
            if symbol == "QQQ" and row[0] == "2025-02-10" and j == 2:
                missing.append(t)
            else:
                bars.append([t, end, current, round(top, 6), round(bottom, 6), close, vol])
            current = close
    stamp = bars[-1][1]
    col = 1 if vix else 4
    quote = {"t": stamp, "price": daily[-1][col], "prev": daily[-2][col]}
    return {"bars": bars, "quote": quote, "active": None, "checked": stamp,
            "payouts": payouts, "missing": missing, "splits": []}


def generate():
    assets = {s: list(prices(s, spec)) for s, spec in ASSETS.items()}
    vix = list(volatility())
    db = {"schema": 1, "demo": True, "assets": assets, "vix": vix, "cutoff": END.isoformat()}
    feed = {s: hours(s, rows) for s, rows in {**assets, "VIX": vix}.items()}
    return db, feed
