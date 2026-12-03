"""Machine-learning anomaly screening for market price observations."""

from __future__ import annotations

import math
from typing import Any, Iterable

import numpy as np
from sklearn.ensemble import IsolationForest


FEATURES = (
    "price",
    "price_change_pct",
    "regional_deviation_pct",
    "price_volatility_pct",
)


def _prepare_rows(rows: Iterable[dict[str, Any]]) -> np.ndarray:
    values = []
    for index, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ValueError(f"Row {index} must be a dictionary")

        current = []
        for feature in FEATURES:
            if feature not in row:
                raise ValueError(f"Row {index} is missing feature: {feature}")
            try:
                value = float(row[feature])
            except (TypeError, ValueError):
                raise ValueError(f"Feature '{feature}' in row {index} must be numeric")
            if not math.isfinite(value):
                raise ValueError(f"Feature '{feature}' in row {index} must be finite")
            current.append(value)

        if current[0] <= 0:
            raise ValueError(f"Price in row {index} must be greater than zero")
        values.append(current)

    if not values:
        raise ValueError("At least one row is required")

    return np.asarray(values, dtype=float)


class MarketAnomalyDetector:
    """
    Isolation Forest model for unusual price-related observations.

    Train it on a representative baseline set. The output is an anomaly signal,
    not a probability and not a legal finding.
    """

    def __init__(
        self,
        contamination: float = 0.05,
        n_estimators: int = 200,
        random_state: int = 42,
    ) -> None:
        if not 0 < contamination <= 0.5:
            raise ValueError("contamination must be greater than 0 and at most 0.5")
        if n_estimators < 10:
            raise ValueError("n_estimators must be at least 10")

        self.contamination = contamination
        self.model = IsolationForest(
            n_estimators=n_estimators,
            contamination=contamination,
            random_state=random_state,
        )
        self.is_fitted = False

    def fit(self, baseline_rows: Iterable[dict[str, Any]]) -> "MarketAnomalyDetector":
        matrix = _prepare_rows(baseline_rows)
        if len(matrix) < 10:
            raise ValueError("At least 10 baseline rows are required for training")
        self.model.fit(matrix)
        self.is_fitted = True
        return self

    def predict(self, rows: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
        if not self.is_fitted:
            raise RuntimeError("The anomaly detector must be fitted before prediction")

        matrix = _prepare_rows(rows)
        labels = self.model.predict(matrix)
        # Larger values mean more unusual relative to the fitted model.
        anomaly_scores = -self.model.decision_function(matrix)

        results = []
        for index, (label, score) in enumerate(zip(labels, anomaly_scores)):
            is_anomaly = int(label) == -1
            results.append({
                "row_index": index,
                "is_anomaly": is_anomaly,
                "risk_level": "review" if is_anomaly else "normal",
                "anomaly_score": round(float(score), 6),
                "reasons": [
                    "The observation differs from patterns learned from the baseline."
                    if is_anomaly else
                    "The observation is not classified as anomalous by this model."
                ],
                "notice": (
                    "An anomaly is not proof of manipulation. Check product matching, "
                    "data quality, costs, taxes, stock and local market conditions."
                ),
            })
        return results
