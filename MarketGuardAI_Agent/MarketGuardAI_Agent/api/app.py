"""Private HTTP API for MarketGuard AI."""
from __future__ import annotations

import hmac
import os
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse

from api.schemas import AnalyzeRequest, TrainAnomalyRequest, DailyHistoryRequest
from trained_model.inference import score_daily_rows
from engine.market_guard_engine import MarketGuardEngine

app = FastAPI(
    title="MarketGuard AI",
    version="1.0.0",
    description="Private screening API called by the MarketWatch backend.",
)

engine = MarketGuardEngine()


def _authorize(x_marketguard_key: str | None) -> None:
    expected = os.getenv("MARKETGUARD_API_KEY", "")
    if len(expected) < 32:
        raise HTTPException(status_code=503, detail="MarketGuard service authentication is not configured.")
    if not x_marketguard_key or not hmac.compare_digest(x_marketguard_key, expected):
        raise HTTPException(status_code=401, detail="Invalid service credentials.")


@app.get("/health")
def health() -> dict[str, str]:
    # Health is intentionally unauthenticated for Render health checks.
    return {"status": "healthy", "service": "MarketGuard AI", "version": app.version}


@app.post("/analyze")
def analyze(
    request: AnalyzeRequest,
    x_marketguard_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _authorize(x_marketguard_key)
    try:
        result = engine.analyze(request.offers)
    except (TypeError, ValueError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return result


@app.post("/train/anomaly")
def train_anomaly(
    request: TrainAnomalyRequest,
    x_marketguard_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _authorize(x_marketguard_key)
    try:
        return engine.fit_anomaly_detector(request.baseline_rows)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/analyze/daily-history")
def analyze_daily_history(
    request: DailyHistoryRequest,
    x_marketguard_key: str | None = Header(default=None),
) -> dict[str, Any]:
    """Score product/day price aggregates with the bundled trained model."""
    _authorize(x_marketguard_key)
    try:
        results = score_daily_rows(request.rows)
    except (TypeError, ValueError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "model": "StandardScaler + IsolationForest",
        "model_status": "loaded",
        "training_sample_size": 40,
        "results": results,
        "notice": "Модель обучена на небольшой демонстрационной выборке; результаты требуют проверки человеком.",
    }


@app.exception_handler(Exception)
async def unexpected_error_handler(_request, exc: Exception):
    # Do not expose stack traces or internal details to remote callers.
    return JSONResponse(status_code=500, content={"detail": "MarketGuard analysis failed."})
