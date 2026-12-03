"""Single-seller price monitoring with explainable statistical signals."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from statistics import median
from typing import Any, Iterable


def _to_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def monitor_price(
    history: Iterable[dict[str, Any]],
    current_price: float,
    as_of: date | str | None = None,
    baseline_days: int = 30,
    min_observations: int = 5,
    warning_increase_pct: float = 10.0,
    high_increase_pct: float = 20.0,
) -> dict[str, Any]:
    """
    Compare a current price with the median of earlier observations.

    History items: {"date": "YYYY-MM-DD", "price": 12345}
    The current observation is evaluated separately and must not be included
    in the baseline history.

    This is a monitoring signal, not a finding of illegal conduct.
    """
    current_price = float(current_price)
    if current_price <= 0:
        raise ValueError("current_price must be greater than zero")
    if baseline_days < 1:
        raise ValueError("baseline_days must be at least 1")
    if min_observations < 2:
        raise ValueError("min_observations must be at least 2")
    if warning_increase_pct < 0 or high_increase_pct < warning_increase_pct:
        raise ValueError("Invalid increase thresholds")

    end_date = _to_date(as_of) if as_of is not None else date.today()
    start_date = end_date - timedelta(days=baseline_days)

    valid = []
    for item in history:
        if not isinstance(item, dict) or "date" not in item or "price" not in item:
            continue
        try:
            observed_date = _to_date(item["date"])
            observed_price = float(item["price"])
        except (TypeError, ValueError):
            continue

        # Only earlier observations belong in the baseline.
        if observed_price > 0 and start_date <= observed_date < end_date:
            valid.append({
                "date": observed_date.isoformat(),
                "price": observed_price,
            })

    valid.sort(key=lambda row: row["date"])
    prices = [row["price"] for row in valid]

    common = {
        "observations": len(prices),
        "baseline_days": baseline_days,
        "window_start": start_date.isoformat(),
        "window_end": (end_date - timedelta(days=1)).isoformat(),
        "current_price": round(current_price, 2),
    }

    if len(prices) < min_observations:
        return {
            **common,
            "status": "insufficient_data",
            "risk_level": "unknown",
            "risk_score": None,
            "baseline_price": round(median(prices), 2) if prices else None,
            "increase_pct": None,
            "reasons": [
                f"At least {min_observations} valid earlier observations are required.",
                "A single current price is not enough to conclude that market conduct is improper.",
            ],
        }

    baseline = median(prices)
    increase_pct = (current_price - baseline) / baseline * 100

    # Score is a transparent screening scale, not a probability.
    if increase_pct >= high_increase_pct:
        score = 80
        level = "high"
        reason = (
            f"Current price is {increase_pct:.2f}% above the historical median, "
            f"exceeding the high screening threshold of {high_increase_pct:.2f}%."
        )
    elif increase_pct >= warning_increase_pct:
        score = 50
        level = "medium"
        reason = (
            f"Current price is {increase_pct:.2f}% above the historical median, "
            f"exceeding the warning threshold of {warning_increase_pct:.2f}%."
        )
    else:
        score = 0
        level = "low"
        reason = (
            "The increase does not reach the configured warning threshold, "
            "or the current price is below the historical median."
        )

    reasons = [reason]
    if increase_pct >= warning_increase_pct:
        reasons.append(
            "This is a single-seller price signal. Check product matching, "
            "stock status, source reliability, costs, taxes, seasonality, and "
            "other market conditions before drawing conclusions."
        )

    return {
        **common,
        "status": "analyzed",
        "risk_level": level,
        "risk_score": score,
        "baseline_price": round(baseline, 2),
        "increase_pct": round(increase_pct, 2),
        "reasons": reasons,
    }
