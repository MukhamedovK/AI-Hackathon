"""Inference adapter for the included daily-price Isolation Forest model."""
from pathlib import Path
import joblib
import pandas as pd

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "models" / "isolation_forest_pipeline.joblib"
FEATURES = ["avg", "min", "max", "n", "daily_change_pct", "spread_pct"]


def score_daily_rows(rows):
    """Score daily aggregates. Required: product,date,n,min,max,avg."""
    if not isinstance(rows, list) or not rows:
        raise ValueError("rows must be a non-empty list")
    frame = pd.DataFrame(rows).copy()
    required = {"product", "date", "n", "min", "max", "avg"}
    missing = required - set(frame.columns)
    if missing:
        raise ValueError("Missing required fields: " + ", ".join(sorted(missing)))
    frame["date"] = pd.to_datetime(frame["date"], errors="raise")
    for col in ["n", "min", "max", "avg"]:
        frame[col] = pd.to_numeric(frame[col], errors="raise")
    if frame[["n", "min", "max", "avg"]].isna().any().any():
        raise ValueError("Numeric fields cannot be empty")
    if (frame["avg"] <= 0).any() or (frame["n"] < 1).any() or (frame["min"] <= 0).any():
        raise ValueError("avg, min and n must be positive")
    if (frame["max"] < frame["min"]).any():
        raise ValueError("max cannot be lower than min")
    frame = frame.sort_values(["product", "date"]).reset_index(drop=True)
    frame["daily_change_pct"] = (frame.groupby("product")["avg"].pct_change()
        .replace([float("inf"), float("-inf")], 0).fillna(0) * 100)
    frame["spread_pct"] = (((frame["max"] - frame["min"]) / frame["avg"] * 100)
        .replace([float("inf"), float("-inf")], 0).fillna(0))
    saved = joblib.load(MODEL_PATH)
    model = saved["pipeline"] if isinstance(saved, dict) else saved
    features = saved.get("features", FEATURES) if isinstance(saved, dict) else FEATURES
    X = frame[features].replace([float("inf"), float("-inf")], 0).fillna(0)
    frame["prediction"] = model.predict(X)
    frame["anomaly_score"] = model.decision_function(X)
    frame["risk_signal"] = frame["prediction"].map({-1: "review", 1: "normal"})
    frame["notice"] = "Статистический сигнал для проверки, не доказательство нарушения."
    frame["date"] = frame["date"].dt.strftime("%Y-%m-%d")
    return frame.to_dict(orient="records")
