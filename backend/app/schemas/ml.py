"""Pydantic v2 schemas for WeatherIQ ML status, metrics, and prediction endpoints."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field


class MLStatusResponse(BaseModel):
    """Availability and provenance summary for the WeatherIQ ML inference service."""

    service_status: Literal["ready", "degraded", "unavailable"]
    inference_runtime_available: bool
    artifacts_present: bool
    models_loaded_in_memory: bool
    model_load_time_ms: float | None = None
    training_hardware: str
    trained_location: str
    supported_coordinates: dict[str, float]
    max_supported_radius_km: float
    dataset_source: str
    dataset_date_range: str
    available_models: list[str]
    disclaimer: str
    error_detail: str | None = None


class MLModelsResponse(BaseModel):
    """Trained model registry, hyperparameters, feature schema, and limitations."""

    schema_version: str
    trained_location: str
    feature_count: int
    feature_columns: list[str]
    chronological_splits: dict[str, Any]
    classification_thresholds: dict[str, float]
    models: list[dict[str, Any]]
    limitations: list[str]


class MLMetricsResponse(BaseModel):
    """Validation tuning scores, 2024–2025 holdout metrics, feature importances, and series."""

    generated_at_utc: str
    training_environment: dict[str, Any]
    dataset: dict[str, Any]
    validation_tuning: dict[str, Any]
    holdout_test_metrics: dict[str, Any]
    feature_importance: dict[str, list[dict[str, Any]]]
    holdout_series: dict[str, list[dict[str, Any]]]
    limitations: list[str]


class MLPredictionRequest(BaseModel):
    """Request payload for next-day temperature or rainfall prediction."""

    city: str = Field(
        default="Chennai",
        description="City label. Only Chennai, India is currently supported by the trained ERA5 models.",
    )
    latitude: float = Field(default=13.0878, ge=-90.0, le=90.0)
    longitude: float = Field(default=80.2785, ge=-180.0, le=180.0)
    input_source: Literal["live_recent_window", "era5_historical"] = Field(
        default="live_recent_window",
        description=(
            "Use 'live_recent_window' (Open-Meteo Forecast recent 16-day window) "
            "or 'era5_historical' (local 2015–2025 ERA5 archive backtest)."
        ),
    )
    target_date: date | None = Field(
        default=None,
        description="Required or optional target date (2015-01-15 to 2025-12-31) when input_source='era5_historical'.",
    )


class MLTemperaturePredictResponse(BaseModel):
    """Next-day mean temperature prediction using XGBoost (primary) and Random Forest (comparison)."""

    location_name: str
    latitude: float
    longitude: float
    distance_from_training_center_km: float
    input_source: Literal["live_recent_window", "era5_historical"]
    input_data_label: str
    observation_date: str
    target_date: str
    primary_model: str
    xgboost_predicted_temp_c: float
    random_forest_predicted_temp_c: float
    persistence_baseline_temp_c: float
    actual_temp_c: float | None = None
    xgboost_error_c: float | None = None
    random_forest_error_c: float | None = None
    latest_observation: dict[str, Any]
    holdout_model_metrics: dict[str, Any]
    inference_time_ms: float
    disclaimer: str


class MLRainfallPredictResponse(BaseModel):
    """Next-day rain occurrence classification and rainfall amount regression response."""

    location_name: str
    latitude: float
    longitude: float
    distance_from_training_center_km: float
    input_source: Literal["live_recent_window", "era5_historical"]
    input_data_label: str
    observation_date: str
    target_date: str
    primary_occurrence_model: str
    xgboost_rain_probability: float
    xgboost_rain_likely: bool
    xgboost_threshold: float
    random_forest_rain_probability: float
    random_forest_rain_likely: bool
    random_forest_threshold: float
    primary_regression_model: str
    random_forest_predicted_rain_mm: float
    xgboost_predicted_rain_mm: float
    actual_rain_mm: float | None = None
    actual_rain_occurred: bool | None = None
    latest_observation: dict[str, Any]
    holdout_model_metrics: dict[str, Any]
    regression_uncertainty_warning: str
    inference_time_ms: float
    disclaimer: str
