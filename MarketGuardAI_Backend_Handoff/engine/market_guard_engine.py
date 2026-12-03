"""Unified orchestration layer for MarketGuard AI prototype."""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Any, Iterable

from engine.data_normalizer import (
    normalize_offer,
    normalized_price_per_unit,
    can_compare,
)
from engine.price_monitor import monitor_price
from engine.coordination_detector import detect_coordination
from engine.trend_analyzer import analyze_trend
from models.fake_discount import analyze_discount
from models.anomaly_detector import MarketAnomalyDetector


_RISK_ORDER = {"low": 1, "medium": 2, "review": 2, "high": 3}


def _risk_from_result(result: dict[str, Any] | None) -> str:
    if not isinstance(result, dict):
        return "unknown"

    value = result.get("risk_level")

    if value in {"low", "medium", "high"}:
        return value

    if value == "review":
        return "medium"

    return "unknown"


def _safe_history(raw: dict[str, Any]) -> list[dict[str, Any]]:
    history = raw.get("history", [])

    if history is None:
        return []

    if not isinstance(history, list):
        raise ValueError("history must be a list of {date, price} objects")

    return history


def _comparison_key(offer: Any) -> tuple[Any, ...] | None:
    """Build a stable key that follows the current can_compare rules."""

    level = offer.comparison_level

    if level == "A":
        return (
            "A",
            offer.item_name.casefold(),
            tuple(sorted(offer.attributes.items())),
            offer.normalized_unit,
            offer.currency,
        )

    if level in {"B", "C"}:
        return (
            level,
            offer.category.casefold(),
            offer.normalized_unit,
            offer.currency,
        )

    return None


class MarketGuardEngine:
    """Runs normalization, price analysis, comparability and ML screening."""

    def __init__(
        self,
        anomaly_detector: MarketAnomalyDetector | None = None,
    ) -> None:
        self.anomaly_detector = anomaly_detector

    def fit_anomaly_detector(
        self,
        baseline_rows: Iterable[dict[str, Any]],
    ) -> dict[str, Any]:
        detector = self.anomaly_detector or MarketAnomalyDetector()
        detector.fit(baseline_rows)
        self.anomaly_detector = detector

        return {
            "status": "trained",
            "model": "IsolationForest",
            "training_rows_minimum": 10,
            "notice": "Anomaly scores are not probabilities or proof of misconduct.",
        }

    def analyze(self, raw_offers: Iterable[dict[str, Any]]) -> dict[str, Any]:
        offers_input = list(raw_offers)
        offer_results = []

        # Each group stores its representative offer and all matching rows.
        comparable_groups: dict[tuple[Any, ...], dict[str, Any]] = {}

        coordination_events = []
        anomaly_rows = []
        anomaly_indexes = []
        local_predictions = {}

        excluded_from_comparison = 0

        for index, raw in enumerate(offers_input):
            if not isinstance(raw, dict):
                offer_results.append({
                    "index": index,
                    "status": "rejected",
                    "errors": ["Offer must be a JSON object."],
                })
                continue

            try:
                offer = normalize_offer(raw)
                history = _safe_history(raw)

                unit_price = normalized_price_per_unit(offer)

                offer_dict = offer.to_dict()
                offer_dict["normalized_price_per_unit"] = round(unit_price, 4)

                item_id = raw.get("item_id") or offer.item_name

                result = {
                    "index": index,
                    "status": "analyzed",
                    "seller_id": offer.seller_id,
                    "item_id": str(item_id),
                    "offer": offer_dict,
                    "analyses": {},
                    "errors": [],
                }

                # Historical price monitoring.
                if history:
                    try:
                        result["analyses"]["price_monitor"] = monitor_price(
                            history=history,
                            current_price=offer.price,
                            as_of=raw.get("as_of"),
                        )
                    except (TypeError, ValueError) as exc:
                        result["errors"].append(f"price_monitor: {exc}")

                    try:
                        result["analyses"]["trend"] = analyze_trend(
                            history,
                            as_of=raw.get("as_of"),
                        )
                    except (TypeError, ValueError) as exc:
                        result["errors"].append(f"trend: {exc}")

                    if raw.get("claimed_old_price") is not None:
                        try:
                            result["analyses"]["discount"] = analyze_discount(
                                history=history,
                                current_price=offer.price,
                                claimed_old_price=raw["claimed_old_price"],
                                as_of=raw.get("as_of"),
                            )
                        except (TypeError, ValueError) as exc:
                            result["errors"].append(f"discount: {exc}")

                # Comparability gate.
                comparison_key = _comparison_key(offer)

                if comparison_key is None:
                    excluded_from_comparison += 1
                    result["comparison_status"] = "excluded"
                    result["comparison_note"] = (
                        "Level D services require manual scope and profile matching."
                    )
                else:
                    group = comparable_groups.get(comparison_key)

                    if group is None:
                        comparable_groups[comparison_key] = {
                            "representative": offer,
                            "rows": [],
                            "item_ids": set(),
                        }
                        group = comparable_groups[comparison_key]

                    # Use the actual comparability function as a safety check.
                    if can_compare(group["representative"], offer):
                        group["rows"].append({
                            "seller_id": offer.seller_id,
                            "normalized_price_per_unit": unit_price,
                            "attributes": offer.attributes,
                        })
                        group["item_ids"].add(str(item_id))

                        result["comparison_status"] = "eligible"
                    else:
                        excluded_from_comparison += 1
                        result["comparison_status"] = "excluded"
                        result["comparison_note"] = (
                            "The offer did not pass the comparability check."
                        )

                # Coordination events use the canonical comparison key,
                # never the externally supplied item_id.
                previous_price = raw.get("previous_price")

                if previous_price is not None and comparison_key is not None:
                    try:
                        previous_price = float(previous_price)

                        if previous_price <= 0:
                            raise ValueError

                        coordination_events.append({
                            "seller_id": offer.seller_id,
                            "item_id": repr(comparison_key),
                            "date": (
                                raw.get("price_change_date")
                                or raw.get("as_of")
                                or date.today().isoformat()
                            ),
                            "previous_price": previous_price,
                            "current_price": offer.price,
                        })

                    except (TypeError, ValueError):
                        result["errors"].append(
                            "coordination: previous_price must be a positive number"
                        )

                # Optional anomaly features.
                features = raw.get("anomaly_features")
                baseline = raw.get("anomaly_baseline_rows")

                if features is not None and baseline is not None:
                    try:
                        if not isinstance(baseline, list) or not 10 <= len(baseline) <= 32:
                            raise ValueError("Anomaly baseline must contain 10 to 32 earlier observations.")
                        # The supplied history is scoped to the current branch and product.
                        # Keep this fit isolated from other requests and from /train/anomaly.
                        local_predictions[index] = MarketAnomalyDetector().fit(baseline).predict([features])[0]
                    except (TypeError, ValueError, RuntimeError) as exc:
                        result["errors"].append(f"anomaly: {exc}")
                elif features is not None:
                    anomaly_rows.append(features)
                    anomaly_indexes.append(index)

                offer_results.append(result)

            except (TypeError, ValueError, KeyError) as exc:
                offer_results.append({
                    "index": index,
                    "status": "rejected",
                    "errors": [str(exc)],
                })

        # Coordination analysis.
        try:
            if coordination_events:
                coordination = detect_coordination(coordination_events)
            else:
                coordination = {
                    "status": "insufficient_data",
                    "signals": [],
                    "signal_count": 0,
                    "skipped_events": 0,
                    "reasons": ["No comparable seller price-change events were supplied."],
                }

        except (TypeError, ValueError) as exc:
            coordination = {
                "status": "error",
                "signals": [],
                "signal_count": 0,
                "risk_level": "unknown",
                "reasons": [f"Coordination analysis could not run: {exc}"],
            }

        # Optional Isolation Forest analysis.
        if (
            self.anomaly_detector is not None
            and self.anomaly_detector.is_fitted
            and anomaly_rows
        ):
            try:
                predictions = self.anomaly_detector.predict(anomaly_rows)
                anomaly_by_index = dict(zip(anomaly_indexes, predictions))
                anomaly_status = "analyzed"

            except (TypeError, ValueError, RuntimeError) as exc:
                anomaly_by_index = {}
                anomaly_status = f"error: {exc}"

        else:
            anomaly_by_index = {}
            anomaly_status = "unknown"

        # Attach anomaly results and calculate offer-level risk.
        for result in offer_results:
            if result["status"] != "analyzed":
                continue

            prediction = local_predictions.get(result["index"]) or anomaly_by_index.get(result["index"])

            result["analyses"]["anomaly"] = prediction or {
                "status": anomaly_status,
                "risk_level": "unknown",
                "reasons": [
                    "A trained Isolation Forest and valid anomaly_features are required."
                ],
            }

            levels = [
                _risk_from_result(value)
                for value in result["analyses"].values()
                if isinstance(value, dict)
            ]

            known = [level for level in levels if level != "unknown"]

            result["overall_risk"] = (
                max(known, key=lambda level: _RISK_ORDER[level])
                if known
                else "unknown"
            )

        # Build comparable group report.
        groups = []

        for key, group in comparable_groups.items():
            rows = group["rows"]

            if not rows:
                continue

            unique_sellers = sorted({
                row["seller_id"] for row in rows
            })

            prices = [
                row["normalized_price_per_unit"]
                for row in rows
            ]

            level = key[0]

            if level == "A":
                comparison_note = (
                    "Exact-name and attribute matching passed the basic comparison gate."
                )
            elif level == "B":
                comparison_note = (
                    "Category-level grouping only. Segment by product attributes, "
                    "quality and brand before drawing price conclusions."
                )
            else:
                comparison_note = (
                    "Standardized service category and unit passed the basic comparison gate."
                )

            groups.append({
                "item_id": sorted(group["item_ids"])[0],
                "comparison_key": repr(key),
                "category": group["representative"].category,
                "comparison_level": level,
                "normalized_unit": group["representative"].normalized_unit,
                "currency": group["representative"].currency,
                "seller_count": len(unique_sellers),
                "seller_ids": unique_sellers,
                "price_min_per_unit": round(min(prices), 4),
                "price_max_per_unit": round(max(prices), 4),
                "comparison_note": comparison_note,
            })

        # Offer-level risk counts.
        risk_counts = {
            "high": 0,
            "medium": 0,
            "low": 0,
            "unknown": 0,
        }

        discount_counts = {
            "high": 0,
            "medium": 0,
            "low": 0,
            "unknown": 0,
        }

        anomaly_counts = {
            "high": 0,
            "medium": 0,
            "low": 0,
            "unknown": 0,
        }

        trend_counts = {
            "rising": 0,
            "falling": 0,
            "stable": 0,
            "unknown": 0,
        }

        for result in offer_results:
            if result["status"] != "analyzed":
                continue

            risk = result.get("overall_risk", "unknown")
            risk_counts[risk if risk in risk_counts else "unknown"] += 1

            analyses = result.get("analyses", {})

            if "discount" in analyses:
                risk = _risk_from_result(analyses["discount"])
                discount_counts[
                    risk if risk in discount_counts else "unknown"
                ] += 1

            if "anomaly" in analyses:
                risk = _risk_from_result(analyses["anomaly"])
                anomaly_counts[
                    risk if risk in anomaly_counts else "unknown"
                ] += 1

            if "trend" in analyses:
                trend = analyses["trend"].get("overall_trend", "unknown")
                trend_counts[
                    trend if trend in trend_counts else "unknown"
                ] += 1

        coordination_signals = coordination.get("signals", [])
        coordination_risk_counts = {
            "high": 0,
            "medium": 0,
            "low": 0,
            "unknown": 0,
        }

        for signal in coordination_signals:
            risk = _risk_from_result(signal)
            coordination_risk_counts[
                risk if risk in coordination_risk_counts else "unknown"
            ] += 1

        analyzed_count = sum(
            result["status"] == "analyzed"
            for result in offer_results
        )

        rejected_count = sum(
            result["status"] == "rejected"
            for result in offer_results
        )

        return {
            "engine": "MarketGuard AI",
            "version": "0.2.0-prototype",
            "status": "completed",
            "summary": {
                "offers_received": len(offers_input),
                "offers_analyzed": analyzed_count,
                "offers_rejected": rejected_count,
                "risk_counts": risk_counts,
                "discount_counts": discount_counts,
                "anomaly_counts": anomaly_counts,
                "trend_counts": trend_counts,
                "coordination_signal_count": len(coordination_signals),
                "coordination_risk_counts": coordination_risk_counts,
                "comparison_groups_count": len(groups),
                "offers_excluded_from_comparison": excluded_from_comparison,
            },
            "offers": offer_results,
            "comparison_groups": groups,
            "coordination": coordination,
            "notice": (
                "All outputs are preliminary screening signals, not proof of collusion, "
                "price manipulation, or legal violations. Human review and source "
                "verification are required."
            ),
        }
