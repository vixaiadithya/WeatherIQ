"""REST router for WeatherIQ ML status, model metadata, metrics, and predictions."""

from fastapi import APIRouter, Query

from app.ml.predict import (
    get_ml_metrics_summary,
    get_ml_models_summary,
    get_ml_status,
    predict_rainfall,
    predict_temperature,
)
from app.schemas.ml import (
    MLMetricsResponse,
    MLModelsResponse,
    MLPredictionRequest,
    MLRainfallPredictResponse,
    MLStatusResponse,
    MLTemperaturePredictResponse,
)

router = APIRouter(prefix="/ml")


@router.get(
    "/status",
    response_model=MLStatusResponse,
    summary="Inspect ML runtime availability and model provenance",
)
def ml_status() -> MLStatusResponse:
    """Return whether serialized CPU models and runtime libraries are ready for inference."""
    return get_ml_status()


@router.get(
    "/models",
    response_model=MLModelsResponse,
    summary="List trained Random Forest and XGBoost models",
)
def ml_models() -> MLModelsResponse:
    """Return trained model configurations, hyperparameters, feature columns, and limitations."""
    return get_ml_models_summary()


@router.get(
    "/metrics",
    response_model=MLMetricsResponse,
    summary="Retrieve validation tuning, 2024–2025 holdout metrics, and comparison series",
)
def ml_metrics(
    series_days: int = Query(
        180,
        ge=30,
        le=730,
        description="Number of trailing 2024–2025 holdout days to return for comparison charts.",
    ),
) -> MLMetricsResponse:
    """Return holdout MAE, RMSE, R², classification scores, feature importances, and chart data."""
    return get_ml_metrics_summary(series_days=series_days)


@router.post(
    "/predict/temperature",
    response_model=MLTemperaturePredictResponse,
    summary="Predict next-day mean temperature (XGBoost primary + Random Forest comparison)",
)
async def ml_predict_temperature(
    payload: MLPredictionRequest,
) -> MLTemperaturePredictResponse:
    """Generate experimental next-day temperature predictions for Chennai, India."""
    return await predict_temperature(payload)


@router.post(
    "/predict/rainfall",
    response_model=MLRainfallPredictResponse,
    summary="Predict next-day rain occurrence probability and experimental rainfall amount",
)
async def ml_predict_rainfall(
    payload: MLPredictionRequest,
) -> MLRainfallPredictResponse:
    """Generate experimental next-day rainfall classification and regression estimates for Chennai."""
    return await predict_rainfall(payload)
