from typing import Any
from pydantic import BaseModel, Field

class AnalyzeRequest(BaseModel):
    offers: list[dict[str, Any]] = Field(default_factory=list, max_length=5000)

class TrainAnomalyRequest(BaseModel):
    baseline_rows: list[dict[str, float]] = Field(min_length=10, max_length=10000)

class DailyHistoryRequest(BaseModel):
    rows: list[dict[str, Any]] = Field(min_length=1, max_length=5000)
