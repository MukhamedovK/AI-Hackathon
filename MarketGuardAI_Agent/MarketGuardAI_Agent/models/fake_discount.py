"""Explainable fake-discount screening based on recorded price history."""

from datetime import date, datetime, timedelta
from statistics import median
from typing import Any, Iterable


def _to_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def analyze_discount(
    history: Iterable[dict[str, Any]],
    current_price: float,
    claimed_old_price: float,
    as_of: date | str | None = None,
    history_days: int = 30,
    meaningful_drop_pct: float = 2.0,
    min_claimed_discount_pct: float = 5.0,
) -> dict[str, Any]:
    """
    Compare a claimed discount with recorded prices in the selected window.

    Each history item should contain:
      {"date": "YYYY-MM-DD", "price": 12345}

    The result is a screening signal, not proof of misconduct.
    """
    current_price = float(current_price)
    claimed_old_price = float(claimed_old_price)

    if current_price <= 0 or claimed_old_price <= 0:
        raise ValueError("Prices must be greater than zero")
    if history_days < 1:
        raise ValueError("history_days must be at least 1")

    end_date = _to_date(as_of) if as_of is not None else date.today()
    start_date = end_date - timedelta(days=history_days - 1)

    observations = []
    for item in history:
        if not isinstance(item, dict) or "date" not in item or "price" not in item:
            continue
        try:
            observed_date = _to_date(item["date"])
            observed_price = float(item["price"])
        except (TypeError, ValueError):
            continue

        if observed_price > 0 and start_date <= observed_date <= end_date:
            observations.append({
                "date": observed_date.isoformat(),
                "price": observed_price,
            })

    observations.sort(key=lambda row: row["date"])
    prices = [row["price"] for row in observations]
    claimed_discount = (
        (claimed_old_price - current_price) / claimed_old_price * 100
    )

    if len(prices) < 3:
        return {
            "status": "insufficient_data",
            "risk_level": "unknown",
            "risk_score": None,
            "reasons": [
                "At least 3 valid price observations are required.",
                "Do not interpret missing history as evidence of a fake discount.",
            ],
            "observations": len(prices),
            "historical_reference_price": round(median(prices), 2) if prices else None,
            "claimed_discount_pct": round(claimed_discount, 2),
            "actual_drop_pct": None,
            "window_start": start_date.isoformat(),
            "window_end": end_date.isoformat(),
        }

    reference_price = median(prices)
    actual_drop = (reference_price - current_price) / reference_price * 100
    score = 0
    reasons = []

    if claimed_discount >= min_claimed_discount_pct and actual_drop < meaningful_drop_pct:
        score += 60
        reasons.append(
            "The advertised discount is at least the configured minimum, "
            "but the current price is not meaningfully below the historical median."
        )
    elif claimed_discount >= min_claimed_discount_pct and claimed_discount - actual_drop >= 10:
        score += 30
        reasons.append(
            "The advertised discount is much larger than the reduction "
            "measured against the historical median."
        )

    if claimed_old_price > reference_price * 1.05:
        score += 25
        reasons.append(
            "The advertised old price is more than 5% above the historical median."
        )

    if len(prices) < 5:
        reasons.append("There are fewer than 5 observations; confidence is limited.")

    score = min(score, 100)
    if score >= 60:
        level = "high"
    elif score >= 25:
        level = "medium"
    else:
        level = "low"

    if not reasons:
        reasons.append("No strong fake-discount pattern was detected in this history.")

    return {
        "status": "analyzed",
        "risk_level": level,
        "risk_score": score,
        "reasons": reasons,
        "observations": len(prices),
        "historical_reference_price": round(reference_price, 2),
        "claimed_discount_pct": round(claimed_discount, 2),
        "actual_drop_pct": round(actual_drop, 2),
        "window_start": start_date.isoformat(),
        "window_end": end_date.isoformat(),
    }
