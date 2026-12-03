"""Screen comparable price increases for suspicious temporal similarity."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Iterable


def _to_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def detect_coordination(
    events: Iterable[dict[str, Any]],
    window_days: int = 3,
    min_sellers: int = 3,
    min_increase_pct: float = 5.0,
    max_time_difference_days: int = 2,
) -> dict[str, Any]:
    """
    Find groups of sellers with comparable items whose prices rose close in time.

    Each event:
      {
        "seller_id": "seller_1",
        "item_id": "same_comparable_product",
        "date": "YYYY-MM-DD",
        "previous_price": 10000,
        "current_price": 11000
      }

    Events should already refer to comparable products/units. This function
    detects temporal patterns only; it cannot establish an agreement or collusion.
    """
    if window_days < 1 or min_sellers < 2 or max_time_difference_days < 0:
        raise ValueError("Invalid coordination settings")
    if min_increase_pct < 0:
        raise ValueError("min_increase_pct cannot be negative")

    grouped: dict[str, list[dict[str, Any]]] = {}
    skipped = 0

    for event in events:
        try:
            seller_id = str(event["seller_id"]).strip()
            item_id = str(event["item_id"]).strip()
            event_date = _to_date(event["date"])
            previous_price = float(event["previous_price"])
            current_price = float(event["current_price"])
            if not seller_id or not item_id or previous_price <= 0 or current_price <= 0:
                raise ValueError
        except (KeyError, TypeError, ValueError):
            skipped += 1
            continue

        increase_pct = (current_price - previous_price) / previous_price * 100
        if increase_pct < min_increase_pct:
            continue

        grouped.setdefault(item_id, []).append({
            "seller_id": seller_id,
            "date": event_date,
            "increase_pct": increase_pct,
        })

    detected = []
    for item_id, item_events in grouped.items():
        item_events.sort(key=lambda row: row["date"])

        # Sliding windows avoid comparing sellers who changed prices too far apart.
        for start in range(len(item_events)):
            first_date = item_events[start]["date"]
            window_events = [
                row for row in item_events[start:]
                if (row["date"] - first_date).days < window_days
            ]

            # Count each seller once in a candidate group.
            by_seller: dict[str, dict[str, Any]] = {}
            for row in window_events:
                by_seller.setdefault(row["seller_id"], row)

            sellers = sorted(by_seller)
            if len(sellers) < min_sellers:
                continue

            selected = [by_seller[seller] for seller in sellers]
            dates = [row["date"] for row in selected]
            time_spread = (max(dates) - min(dates)).days
            if time_spread > max_time_difference_days:
                continue

            average_increase = sum(
                row["increase_pct"] for row in selected
            ) / len(selected)

            candidate = {
                "item_id": item_id,
                "seller_ids": sellers,
                "seller_count": len(sellers),
                "first_change_date": min(dates).isoformat(),
                "last_change_date": max(dates).isoformat(),
                "time_difference_days": time_spread,
                "average_increase_pct": round(average_increase, 2),
                "risk_level": "high",
                "risk_score": 70,
                "reasons": [
                    f"{len(sellers)} sellers increased the price of the same comparable item "
                    f"by at least {min_increase_pct:.2f}% within {time_spread} day(s).",
                    "Temporal similarity is a screening signal only. Check independent "
                    "cost changes, taxes, supply shocks, promotions, and source accuracy.",
                ],
            }

            # Avoid returning duplicate or contained groups for the same item.
            signature = (item_id, tuple(sellers), candidate["first_change_date"],
                         candidate["last_change_date"])
            if not any(
                (row["item_id"], tuple(row["seller_ids"]), row["first_change_date"],
                 row["last_change_date"]) == signature
                for row in detected
            ):
                detected.append(candidate)

    return {
        "status": "analyzed",
        "signals": detected,
        "signal_count": len(detected),
        "skipped_events": skipped,
        "settings": {
            "window_days": window_days,
            "min_sellers": min_sellers,
            "min_increase_pct": min_increase_pct,
            "max_time_difference_days": max_time_difference_days,
        },
        "notice": (
            "These results identify temporal price patterns, not proof of collusion "
            "or a legal violation."
        ),
    }
