"""Explainable price-trend analysis for MarketGuard AI."""
from datetime import date, datetime
from math import isfinite
from statistics import median


def _day(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def _load(history, date_key, price_key):
    rows, skipped = [], 0
    for row in history:
        try:
            d = _day(row[date_key])
            p = float(row[price_key])
            if not isfinite(p) or p <= 0:
                raise ValueError
            rows.append((d, p))
        except (KeyError, TypeError, ValueError, OverflowError):
            skipped += 1
    # Latest input row wins when multiple observations share a date.
    unique = {d: p for d, p in rows}
    return sorted(unique.items()), skipped


def _metrics(rows, days, as_of, minimum):
    start = date.fromordinal(as_of.toordinal() - days + 1)
    prices = [p for d, p in rows if start <= d <= as_of]
    if len(prices) < minimum:
        return {"status": "unknown", "observations": len(prices),
                "median_price": None, "min_price": None, "max_price": None,
                "change_pct": None, "volatility_pct": None}
    change = (prices[-1] - prices[0]) / prices[0] * 100
    med = median(prices)
    direction = "rising" if change > 1 else "falling" if change < -1 else "stable"
    return {"status": direction, "observations": len(prices),
            "median_price": round(med, 4), "min_price": round(min(prices), 4),
            "max_price": round(max(prices), 4), "change_pct": round(change, 4),
            "volatility_pct": round((max(prices) - min(prices)) / med * 100, 4)}


def analyze_trend(history, as_of=None, windows=(7, 30, 60, 90),
                  min_observations=5, change_threshold_pct=10.0,
                  stability_cv_pct=1.0, date_key="date", price_key="price"):
    """Return descriptive trend metrics; signals are not proof of misconduct."""
    if min_observations < 2:
        raise ValueError("min_observations must be at least 2")
    if change_threshold_pct <= 0 or stability_cv_pct < 0:
        raise ValueError("invalid thresholds")
    if not windows or any(not isinstance(w, int) or w <= 0 for w in windows):
        raise ValueError("windows must contain positive integers")

    rows, skipped = _load(history, date_key, price_key)
    as_of_day = _day(as_of) if as_of is not None else (rows[-1][0] if rows else date.today())
    rows = [(d, p) for d, p in rows if d <= as_of_day]

    if len(rows) < min_observations:
        return {"status": "unknown", "overall_trend": "unknown", "windows": {},
                "change_points": [], "price_stability": "unknown",
                "reasons": ["Insufficient valid observations for trend analysis."],
                "metrics": {"valid_observations": len(rows),
                            "skipped_observations": skipped},
                "notice": "Descriptive market monitoring only; not a legal conclusion."}

    window_results = {f"{w}d": _metrics(rows, w, as_of_day, min_observations)
                      for w in windows}
    first, last = rows[0][1], rows[-1][1]
    total_change = (last - first) / first * 100
    overall = "rising" if total_change > 1 else "falling" if total_change < -1 else "stable"

    changes = []
    for (prev_d, prev_p), (cur_d, cur_p) in zip(rows, rows[1:]):
        pct = (cur_p - prev_p) / prev_p * 100
        if abs(pct) >= change_threshold_pct:
            changes.append({"date": cur_d.isoformat(), "previous_date": prev_d.isoformat(),
                            "previous_price": round(prev_p, 4),
                            "current_price": round(cur_p, 4),
                            "change_pct": round(pct, 4),
                            "direction": "increase" if pct > 0 else "decrease"})

    prices = [p for _, p in rows]
    med = median(prices)
    range_pct = (max(prices) - min(prices)) / med * 100
    stability = "unusually_stable" if range_pct <= stability_cv_pct else "variable"
    reasons = [f"Observed overall price trend is {overall} ({total_change:.2f}%)."]
    if changes:
        reasons.append(f"Detected {len(changes)} abrupt price change(s) above threshold.")
    if stability == "unusually_stable":
        reasons.append("Observed prices have a narrow range; this alone does not imply coordination.")

    return {"status": "ok", "overall_trend": overall, "windows": window_results,
            "change_points": changes, "price_stability": stability, "reasons": reasons,
            "metrics": {"valid_observations": len(rows), "skipped_observations": skipped,
                        "first_date": rows[0][0].isoformat(),
                        "last_date": rows[-1][0].isoformat(),
                        "first_price": round(first, 4), "last_price": round(last, 4),
                        "total_change_pct": round(total_change, 4),
                        "observed_range_pct": round(range_pct, 4)},
            "notice": "Descriptive market monitoring only; not a legal conclusion."}
