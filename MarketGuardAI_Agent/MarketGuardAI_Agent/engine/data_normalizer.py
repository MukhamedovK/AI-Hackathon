"""Normalize product/service observations before market analysis."""

from __future__ import annotations

import re
from dataclasses import dataclass, asdict
from typing import Any


VALID_LEVELS = {"A", "B", "C", "D"}


@dataclass
class NormalizedOffer:
    seller_id: str
    branch_id: str | None
    item_name: str
    category: str
    comparison_level: str
    price: float
    currency: str
    unit: str
    quantity: float
    normalized_unit: str
    normalized_unit_quantity: float
    attributes: dict[str, Any]
    source: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _clean_text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _positive_number(value: Any, field_name: str) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field_name} must be a number")
    if number <= 0:
        raise ValueError(f"{field_name} must be greater than zero")
    return number


def normalize_offer(raw: dict[str, Any]) -> NormalizedOffer:
    """
    Required keys:
      seller_id, item_name, category, comparison_level, price, unit, quantity

    Level meaning:
      A: same exact product/model/article
      B: same product type, different attributes/quality
      C: standardized measurable service
      D: individually scoped service
    """
    required = [
        "seller_id", "item_name", "category",
        "comparison_level", "price", "unit", "quantity"
    ]
    missing = [key for key in required if raw.get(key) in (None, "")]
    if missing:
        raise ValueError("Missing required fields: " + ", ".join(missing))

    level = _clean_text(raw["comparison_level"]).upper()
    if level not in VALID_LEVELS:
        raise ValueError("comparison_level must be A, B, C, or D")

    price = _positive_number(raw["price"], "price")
    quantity = _positive_number(raw["quantity"], "quantity")
    unit = _clean_text(raw["unit"]).lower()
    currency = _clean_text(raw.get("currency", "UZS")).upper()

    # Unit conversion is deliberately conservative. We only convert within
    # known compatible dimensions; unknown units remain as supplied.
    conversions = {
        "kg": ("g", 1000.0),
        "g": ("g", 1.0),
        "l": ("ml", 1000.0),
        "ml": ("ml", 1.0),
        "m": ("cm", 100.0),
        "cm": ("cm", 1.0),
        "шт": ("шт", 1.0),
        "dona": ("шт", 1.0),
        "piece": ("шт", 1.0),
        "km": ("m", 1000.0),
        "m2": ("m2", 1.0),
        "m²": ("m2", 1.0),
        "hour": ("minute", 60.0),
        "soat": ("minute", 60.0),
        "minute": ("minute", 1.0),
        "minut": ("minute", 1.0),
    }
    normalized_unit, multiplier = conversions.get(unit, (unit, 1.0))

    # For level D, unit-price comparisons may be misleading because scope
    # differs. Keep the normalized fields but require attribute/profile review.
    total_base_quantity = quantity * multiplier
    price_per_base_unit = price / total_base_quantity

    attributes = raw.get("attributes") or {}
    if not isinstance(attributes, dict):
        raise ValueError("attributes must be a dictionary")

    return NormalizedOffer(
        seller_id=_clean_text(raw["seller_id"]),
        branch_id=_clean_text(raw.get("branch_id")) or None,
        item_name=_clean_text(raw["item_name"]),
        category=_clean_text(raw["category"]),
        comparison_level=level,
        price=price,
        currency=currency,
        unit=unit,
        quantity=quantity,
        normalized_unit=normalized_unit,
        normalized_unit_quantity=total_base_quantity,
        attributes=attributes,
        source=_clean_text(raw.get("source")) or None,
    )


def normalized_price_per_unit(offer: NormalizedOffer) -> float:
    """Return price per normalized base unit."""
    return offer.price / offer.normalized_unit_quantity


def can_compare(first: NormalizedOffer, second: NormalizedOffer) -> bool:
    """
    Basic comparability gate.
    A requires same normalized item and attributes.
    B requires same category; attribute segmentation is handled downstream.
    C requires same normalized service unit.
    D is not automatically comparable without scope/profile matching.
    """
    if first.currency != second.currency:
        return False
    if first.comparison_level != second.comparison_level:
        return False

    level = first.comparison_level
    if level == "A":
        return (
            first.item_name.casefold() == second.item_name.casefold()
            and first.attributes == second.attributes
            and first.normalized_unit == second.normalized_unit
        )
    if level == "B":
        return (
            first.category.casefold() == second.category.casefold()
            and first.normalized_unit == second.normalized_unit
        )
    if level == "C":
        return (
            first.category.casefold() == second.category.casefold()
            and first.normalized_unit == second.normalized_unit
        )
    # Individual services need manual or richer structured matching.
    return False
