"""Lazy, single-threaded CPU model loading and low-memory live/backtest ML inference."""

from __future__ import annotations

import csv
import gc
import importlib.util
import json
import math
import threading
import time
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.exceptions import (
    AppError,
    DataUnavailableError,
    UpstreamServiceError,
    UpstreamTimeoutError,
    ValidationDomainError,
)
from app.ml.features import build_inference_feature_vector
from app.schemas.ml import (
    MLMetricsResponse,
    MLModelsResponse,
    MLPredictionRequest,
    MLRainfallPredictResponse,
    MLStatusResponse,
    MLTemperaturePredictResponse,
)

ML_BASE_DIR = Path(__file__).resolve().parent
ML_MODELS_DIR = ML_BASE_DIR / "models"
ML_DATA_CSV = ML_BASE_DIR / "data" / "chennai_era5_daily_2015_2025.csv"

CHENNAI_LAT = 13.0878
CHENNAI_LON = 80.2785
MAX_SUPPORTED_RADIUS_KM = 60.0

MODEL_KEYS: tuple[str, ...] = (
    "temp_rf",
    "temp_xgb",
    "rain_reg_rf",
    "rain_reg_xgb",
    "rain_clf_rf",
    "rain_clf_xgb",
)
TEMPERATURE_MODEL_KEYS: tuple[str, ...] = ("temp_xgb", "temp_rf")
RAINFALL_MODEL_KEYS: tuple[str, ...] = (
    "rain_clf_xgb",
    "rain_clf_rf",
    "rain_reg_rf",
    "rain_reg_xgb",
)

MODEL_ARTIFACT_FILES: tuple[str, ...] = tuple(f"{k}.joblib" for k in MODEL_KEYS)

EXPERIMENTAL_DISCLAIMER = (
    "Experimental ML estimates trained on Chennai ERA5 reanalysis (2015–2025). "
    "These outputs are NOT official meteorological forecasts."
)

RAINFALL_REGRESSION_WARNING = (
    "Exact next-day rainfall millimeter amounts carry high uncertainty (holdout R² ≈ 0.40, "
    "RMSE ≈ 6.8 mm) due to extreme convective monsoon peaks. Use rain-occurrence probability "
    "(XGBoost ROC-AUC = 0.871) as the primary rainfall indicator."
)

# Per-model thread-safe cache prevents duplicate concurrent loads while allowing lazy task loading.
_MODEL_CACHE: dict[str, Any] = {}
_MODEL_LOAD_TIMES_MS: dict[str, float] = {}
_MODEL_LOCKS: dict[str, threading.Lock] = {key: threading.Lock() for key in MODEL_KEYS}


class MLRuntimeUnavailableError(AppError):
    """Raised when ML artifacts or CPU inference libraries are unavailable in the runtime."""

    def __init__(self, message: str, *, code: str = "ml_runtime_unavailable") -> None:
        super().__init__(message, status_code=503, code=code)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance in kilometers between two coordinate pairs."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def validate_ml_location(city: str, latitude: float, longitude: float) -> float:
    """Enforce Chennai-only domain scope for trained ERA5 models."""
    cleaned_city = (city or "").strip().lower()
    distance_km = haversine_km(latitude, longitude, CHENNAI_LAT, CHENNAI_LON)

    city_mismatch = bool(cleaned_city) and not any(
        token in cleaned_city for token in ("chennai", "madras", "tamil nadu")
    )
    if city_mismatch or distance_km > MAX_SUPPORTED_RADIUS_KM:
        raise ValidationDomainError(
            "WeatherIQ ML models are trained exclusively on Chennai, India (ERA5 2015–2025). "
            f"Requested location ('{city}', {latitude:.2f}, {longitude:.2f}; {distance_km:.0f} km away) "
            "is outside the calibrated training domain and is currently unsupported.",
            code="unsupported_ml_location",
        )
    return round(distance_km, 2)


def _check_ml_runtime_packages() -> tuple[bool, str | None]:
    """Check runtime library availability via find_spec without importing heavy modules."""
    for mod in ("joblib", "numpy", "sklearn", "xgboost"):
        if importlib.util.find_spec(mod) is None:
            return False, f"Missing ML inference dependency: {mod}"
    return True, None


def _artifacts_exist() -> bool:
    return (
        (ML_MODELS_DIR / "preprocessing_config.json").exists()
        and (ML_MODELS_DIR / "evaluation_report.json").exists()
        and all((ML_MODELS_DIR / name).exists() for name in MODEL_ARTIFACT_FILES)
    )


def _configure_single_thread(model: Any) -> Any:
    """Pin sklearn/XGBoost estimators to 1 thread for predictable low-CPU/low-RAM execution."""
    if hasattr(model, "n_jobs"):
        try:
            model.n_jobs = 1
        except Exception:
            pass
    if hasattr(model, "set_params"):
        try:
            if "n_jobs" in model.get_params(deep=False):
                model.set_params(n_jobs=1)
        except Exception:
            pass
    if hasattr(model, "get_booster"):
        try:
            model.get_booster().set_param({"nthread": 1})
        except Exception:
            pass
    return model


@lru_cache(maxsize=1)
def load_preprocessing_config() -> dict[str, Any]:
    path = ML_MODELS_DIR / "preprocessing_config.json"
    if not path.exists():
        raise MLRuntimeUnavailableError(
            "ML preprocessing configuration is missing. Run `python -m app.ml.train` locally.",
            code="ml_models_missing",
        )
    return json.loads(path.read_text(encoding="utf-8"))


def _read_evaluation_report() -> dict[str, Any]:
    path = ML_MODELS_DIR / "evaluation_report.json"
    if not path.exists():
        raise MLRuntimeUnavailableError(
            "ML evaluation report is missing. Run `python -m app.ml.train` locally.",
            code="ml_models_missing",
        )
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def load_lightweight_report_summary() -> dict[str, Any]:
    """Cache only compact metadata/metrics (~3 KB) without retaining large chart arrays in RAM."""
    full = _read_evaluation_report()
    return {
        "generated_at_utc": full["generated_at_utc"],
        "training_environment": full["training_environment"],
        "dataset": full["dataset"],
        "validation_tuning": full["validation_tuning"],
        "holdout_test_metrics": full["holdout_test_metrics"],
        "limitations": full["limitations"],
    }


def _ensure_single_model_loaded(model_key: str) -> Any:
    cached = _MODEL_CACHE.get(model_key)
    if cached is not None:
        return cached

    lock = _MODEL_LOCKS[model_key]
    with lock:
        cached = _MODEL_CACHE.get(model_key)
        if cached is not None:
            return cached

        runtime_ok, err_msg = _check_ml_runtime_packages()
        if not runtime_ok:
            raise MLRuntimeUnavailableError(
                err_msg
                or "ML inference packages (scikit-learn, xgboost, numpy, joblib) are not installed.",
                code="ml_runtime_unavailable",
            )
        model_path = ML_MODELS_DIR / f"{model_key}.joblib"
        if not model_path.exists():
            raise MLRuntimeUnavailableError(
                f"Trained ML model artifact '{model_key}.joblib' is missing. Run `python -m app.ml.train` first.",
                code="ml_models_missing",
            )

        import joblib

        t0 = time.perf_counter()
        loaded = _configure_single_thread(joblib.load(model_path))
        load_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        _MODEL_CACHE[model_key] = loaded
        _MODEL_LOAD_TIMES_MS[model_key] = load_ms
        gc.collect()
        return loaded


def load_cached_models(
    model_names: tuple[str, ...] = MODEL_KEYS,
) -> tuple[dict[str, Any], float]:
    """Lazily load only the requested models once per process, protected by per-model locks."""
    t0 = time.perf_counter()
    loaded = {name: _ensure_single_model_loaded(name) for name in model_names}
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return loaded, elapsed_ms


def get_ml_status() -> MLStatusResponse:
    """Return current ML readiness without forcing heavy models into RAM."""
    runtime_ok, err_msg = _check_ml_runtime_packages()
    artifacts_ok = _artifacts_exist()
    models_in_memory = len(_MODEL_CACHE) > 0
    total_load_ms = (
        round(sum(_MODEL_LOAD_TIMES_MS.values()), 2) if _MODEL_LOAD_TIMES_MS else None
    )

    if not artifacts_ok and err_msg is None:
        err_msg = "Trained .joblib artifacts or evaluation JSON files were not found."

    if runtime_ok and artifacts_ok and err_msg is None:
        status: str = "ready"
    elif (ML_MODELS_DIR / "evaluation_report.json").exists():
        status = "degraded"
    else:
        status = "unavailable"

    return MLStatusResponse(
        service_status=status,
        inference_runtime_available=runtime_ok,
        artifacts_present=artifacts_ok,
        models_loaded_in_memory=models_in_memory,
        model_load_time_ms=total_load_ms,
        training_hardware="CPU-only (no CUDA / GPU required)",
        trained_location="Chennai, India",
        supported_coordinates={"latitude": CHENNAI_LAT, "longitude": CHENNAI_LON},
        max_supported_radius_km=MAX_SUPPORTED_RADIUS_KM,
        dataset_source="Open-Meteo Historical Weather API (ERA5 Reanalysis)",
        dataset_date_range="2015-01-01 to 2025-12-31",
        available_models=list(MODEL_KEYS),
        disclaimer=EXPERIMENTAL_DISCLAIMER,
        error_detail=err_msg,
    )


def get_ml_models_summary() -> MLModelsResponse:
    """Return trained model metadata, tuned hyperparameters, and feature schema."""
    config = load_preprocessing_config()
    summary = load_lightweight_report_summary()
    tuning = summary["validation_tuning"]
    thresholds = config["classification_thresholds"]
    holdout = summary["holdout_test_metrics"]

    models_list = [
        {
            "id": "temp_xgb",
            "task": "Next-Day Mean Temperature (°C)",
            "role": "Primary Temperature Model",
            "algorithm": "XGBoost Regressor (hist, CPU)",
            "best_params": tuning["temperature"]["xgboost"]["best_params"],
            "holdout_metrics": holdout["temperature"]["xgboost"],
        },
        {
            "id": "temp_rf",
            "task": "Next-Day Mean Temperature (°C)",
            "role": "Comparison Temperature Model",
            "algorithm": "scikit-learn RandomForestRegressor",
            "best_params": tuning["temperature"]["random_forest"]["best_params"],
            "holdout_metrics": holdout["temperature"]["random_forest"],
        },
        {
            "id": "rain_clf_xgb",
            "task": "Next-Day Rain Occurrence (>= 1.0 mm)",
            "role": "Primary Rainfall Indicator",
            "algorithm": "XGBoost Classifier (hist, CPU)",
            "threshold": thresholds["rain_clf_xgb"],
            "best_params": tuning["rainfall_occurrence"]["xgboost"]["best_params"],
            "holdout_metrics": holdout["rainfall_occurrence_ge_1mm"]["xgboost"],
        },
        {
            "id": "rain_clf_rf",
            "task": "Next-Day Rain Occurrence (>= 1.0 mm)",
            "role": "Comparison Classifier",
            "algorithm": "scikit-learn RandomForestClassifier",
            "threshold": thresholds["rain_clf_rf"],
            "best_params": tuning["rainfall_occurrence"]["random_forest"]["best_params"],
            "holdout_metrics": holdout["rainfall_occurrence_ge_1mm"]["random_forest"],
        },
        {
            "id": "rain_reg_rf",
            "task": "Next-Day Rainfall Amount (mm)",
            "role": "Experimental Comparison Regression",
            "algorithm": "scikit-learn RandomForestRegressor",
            "best_params": tuning["rainfall_regression"]["random_forest"]["best_params"],
            "holdout_metrics": holdout["rainfall_regression"]["random_forest"],
        },
        {
            "id": "rain_reg_xgb",
            "task": "Next-Day Rainfall Amount (mm)",
            "role": "Experimental Comparison Regression",
            "algorithm": "XGBoost Regressor (hist, CPU)",
            "best_params": tuning["rainfall_regression"]["xgboost"]["best_params"],
            "holdout_metrics": holdout["rainfall_regression"]["xgboost"],
        },
    ]

    return MLModelsResponse(
        schema_version=config["schema_version"],
        trained_location=config["location_name"],
        feature_count=config["feature_count"],
        feature_columns=config["feature_columns"],
        chronological_splits=config["chronological_splits"],
        classification_thresholds=thresholds,
        models=models_list,
        limitations=summary["limitations"],
    )


def get_ml_metrics_summary(*, series_days: int = 180) -> MLMetricsResponse:
    """Return validation/holdout metrics, feature importances, and holdout series."""
    report = _read_evaluation_report()
    preview = report.get("holdout_series_preview", {})
    temp_series = preview.get("temperature", [])
    rain_series = preview.get("rainfall", [])

    if series_days > 0:
        temp_series = temp_series[-series_days:]
        rain_series = rain_series[-series_days:]

    return MLMetricsResponse(
        generated_at_utc=report["generated_at_utc"],
        training_environment=report["training_environment"],
        dataset=report["dataset"],
        validation_tuning=report["validation_tuning"],
        holdout_test_metrics=report["holdout_test_metrics"],
        feature_importance=report["feature_importance"],
        holdout_series={"temperature": temp_series, "rainfall": rain_series},
        limitations=report["limitations"],
    )


async def _fetch_live_recent_feature_vector(
    latitude: float,
    longitude: float,
    external_client: httpx.AsyncClient | None = None,
) -> tuple[Any, str, str, dict[str, Any], str]:
    """Fetch 16-day Open-Meteo Forecast/Recent window and build a (1, 34) NumPy array without pandas."""
    settings = get_settings()
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "timezone": "auto",
        "past_days": 16,
        "forecast_days": 1,
        "daily": ",".join(
            [
                "temperature_2m_mean",
                "temperature_2m_max",
                "temperature_2m_min",
                "relative_humidity_2m_mean",
                "pressure_msl_mean",
                "wind_speed_10m_max",
                "wind_speed_10m_mean",
                "wind_direction_10m_dominant",
                "cloud_cover_mean",
                "precipitation_sum",
            ]
        ),
    }

    try:
        if external_client is not None:
            resp = await external_client.get(settings.OPEN_METEO_FORECAST_URL, params=params)
        else:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(settings.HTTP_TIMEOUT_SECONDS)
            ) as client:
                resp = await client.get(settings.OPEN_METEO_FORECAST_URL, params=params)
        resp.raise_for_status()
        payload = resp.json()
    except httpx.TimeoutException as exc:
        raise UpstreamTimeoutError(
            "Open-Meteo timed out while fetching recent weather inputs for ML inference."
        ) from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise UpstreamServiceError(
            f"Unable to retrieve live recent weather inputs from Open-Meteo: {exc}"
        ) from exc

    daily = payload.get("daily")
    if not isinstance(daily, dict) or not isinstance(daily.get("time"), list) or len(daily["time"]) < 14:
        raise DataUnavailableError(
            "Insufficient recent daily observations from Open-Meteo to construct lag features."
        )

    times = daily["time"]
    records = [
        {
            "date": times[idx],
            "temp_mean_c": (daily.get("temperature_2m_mean") or [])[idx]
            if idx < len(daily.get("temperature_2m_mean") or [])
            else None,
            "temp_max_c": (daily.get("temperature_2m_max") or [])[idx]
            if idx < len(daily.get("temperature_2m_max") or [])
            else None,
            "temp_min_c": (daily.get("temperature_2m_min") or [])[idx]
            if idx < len(daily.get("temperature_2m_min") or [])
            else None,
            "humidity_mean_pct": (daily.get("relative_humidity_2m_mean") or [])[idx]
            if idx < len(daily.get("relative_humidity_2m_mean") or [])
            else None,
            "pressure_msl_mean_hpa": (daily.get("pressure_msl_mean") or [])[idx]
            if idx < len(daily.get("pressure_msl_mean") or [])
            else None,
            "wind_speed_max_kmh": (daily.get("wind_speed_10m_max") or [])[idx]
            if idx < len(daily.get("wind_speed_10m_max") or [])
            else None,
            "wind_speed_mean_kmh": (daily.get("wind_speed_10m_mean") or [])[idx]
            if idx < len(daily.get("wind_speed_10m_mean") or [])
            else None,
            "wind_direction_deg": (daily.get("wind_direction_10m_dominant") or [])[idx]
            if idx < len(daily.get("wind_direction_10m_dominant") or [])
            else None,
            "cloud_cover_mean_pct": (daily.get("cloud_cover_mean") or [])[idx]
            if idx < len(daily.get("cloud_cover_mean") or [])
            else None,
            "precip_sum_mm": (daily.get("precipitation_sum") or [])[idx]
            if idx < len(daily.get("precipitation_sum") or [])
            else None,
        }
        for idx in range(len(times))
    ]

    try:
        feature_vector, obs_date, target_date_str, latest_obs = build_inference_feature_vector(
            records
        )
    except ValueError as exc:
        raise DataUnavailableError(
            f"Unable to compute 14-day rolling weather features from live Open-Meteo response: {exc}"
        ) from exc

    return (
        feature_vector,
        obs_date,
        target_date_str,
        latest_obs,
        "Open-Meteo Live Forecast/Recent Daily Window (NWP assimilation — distinct from ERA5 archive)",
    )


def _prepare_era5_backtest_row(
    target_date: date | None,
) -> tuple[Any, str, str, dict[str, Any], float, float, str]:
    """Stream only the required 15-day slice from the local ERA5 CSV without loading pandas."""
    if not ML_DATA_CSV.exists():
        raise MLRuntimeUnavailableError(
            "Local Chennai ERA5 CSV dataset is missing; historical backtest mode is unavailable.",
            code="ml_dataset_missing",
        )

    all_dates: list[str] = []
    window_rows: list[dict[str, Any]] = []
    target_row: dict[str, Any] | None = None

    if target_date is not None:
        resolved_target = target_date
        obs_date = resolved_target - timedelta(days=1)
        window_start_iso = (obs_date - timedelta(days=13)).isoformat()
        target_iso = resolved_target.isoformat()

        with ML_DATA_CSV.open("r", encoding="utf-8", newline="") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                dt_str = row.get("date", "")
                if not all_dates:
                    all_dates.append(dt_str)
                last_dt_seen = dt_str
                if window_start_iso <= dt_str <= obs_date.isoformat():
                    window_rows.append(row)
                elif dt_str == target_iso:
                    target_row = row

        min_supervised_target = (
            (date.fromisoformat(all_dates[0]) + timedelta(days=14)).isoformat()
            if all_dates
            else "2015-01-15"
        )
        max_supervised_target = last_dt_seen if all_dates else "2025-12-31"
    else:
        tail_rows: list[dict[str, Any]] = []
        with ML_DATA_CSV.open("r", encoding="utf-8", newline="") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                tail_rows.append(row)
                if len(tail_rows) > 15:
                    tail_rows.pop(0)
        if len(tail_rows) < 15:
            raise MLRuntimeUnavailableError(
                "Local Chennai ERA5 CSV has insufficient rows for historical backtesting.",
                code="ml_dataset_missing",
            )
        target_row = tail_rows[-1]
        window_rows = tail_rows[:-1]
        resolved_target = date.fromisoformat(target_row["date"])
        obs_date = resolved_target - timedelta(days=1)
        target_iso = resolved_target.isoformat()
        min_supervised_target = "2015-01-15"
        max_supervised_target = target_iso

    if target_row is None or len(window_rows) < 14:
        raise ValidationDomainError(
            f"Target date '{target_iso}' is outside the available Chennai ERA5 supervised window "
            f"({min_supervised_target} to {max_supervised_target}).",
            code="invalid_ml_backtest_date",
        )

    try:
        feature_vector, obs_date_str, target_date_str, latest_obs = build_inference_feature_vector(
            window_rows,
            observation_date=obs_date,
        )
    except ValueError as exc:
        raise ValidationDomainError(
            f"Target alignment gap or incomplete 14-day history for '{target_iso}': {exc}",
            code="invalid_ml_backtest_date",
        ) from exc

    return (
        feature_vector,
        obs_date_str,
        target_date_str,
        latest_obs,
        float(target_row["temp_mean_c"]),
        float(target_row["precip_sum_mm"]),
        "Open-Meteo ERA5 Historical Reanalysis Archive (2015–2025)",
    )


async def predict_temperature(
    request: MLPredictionRequest,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> MLTemperaturePredictResponse:
    """Run next-day temperature prediction via lazily cached XGBoost and Random Forest."""
    distance_km = validate_ml_location(request.city, request.latitude, request.longitude)
    models, _ = load_cached_models(TEMPERATURE_MODEL_KEYS)
    summary = load_lightweight_report_summary()

    actual_temp_c: float | None = None
    if request.input_source == "era5_historical":
        X, obs_date, target_date_str, latest_obs, actual_t, _actual_r, source_label = (
            _prepare_era5_backtest_row(request.target_date)
        )
        actual_temp_c = round(actual_t, 2)
    else:
        X, obs_date, target_date_str, latest_obs, source_label = (
            await _fetch_live_recent_feature_vector(
                request.latitude, request.longitude, external_client=http_client
            )
        )

    t0 = time.perf_counter()
    xgb_pred = round(float(models["temp_xgb"].predict(X)[0]), 2)
    rf_pred = round(float(models["temp_rf"].predict(X)[0]), 2)
    inference_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    xgb_err = round(xgb_pred - actual_temp_c, 2) if actual_temp_c is not None else None
    rf_err = round(rf_pred - actual_temp_c, 2) if actual_temp_c is not None else None

    return MLTemperaturePredictResponse(
        location_name="Chennai, India",
        latitude=request.latitude,
        longitude=request.longitude,
        distance_from_training_center_km=distance_km,
        input_source=request.input_source,
        input_data_label=source_label,
        observation_date=obs_date,
        target_date=target_date_str,
        primary_model="XGBoost Regressor (CPU hist)",
        xgboost_predicted_temp_c=xgb_pred,
        random_forest_predicted_temp_c=rf_pred,
        persistence_baseline_temp_c=latest_obs["temp_mean_c"],
        actual_temp_c=actual_temp_c,
        xgboost_error_c=xgb_err,
        random_forest_error_c=rf_err,
        latest_observation=latest_obs,
        holdout_model_metrics=summary["holdout_test_metrics"]["temperature"],
        inference_time_ms=inference_ms,
        disclaimer=EXPERIMENTAL_DISCLAIMER,
    )


async def predict_rainfall(
    request: MLPredictionRequest,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> MLRainfallPredictResponse:
    """Run next-day rain occurrence classification and mm regression lazily."""
    distance_km = validate_ml_location(request.city, request.latitude, request.longitude)
    models, _ = load_cached_models(RAINFALL_MODEL_KEYS)
    config = load_preprocessing_config()
    summary = load_lightweight_report_summary()

    actual_rain_mm: float | None = None
    actual_rain_occurred: bool | None = None
    if request.input_source == "era5_historical":
        X, obs_date, target_date_str, latest_obs, _actual_t, actual_r, source_label = (
            _prepare_era5_backtest_row(request.target_date)
        )
        actual_rain_mm = round(actual_r, 2)
        actual_rain_occurred = actual_r >= 1.0
    else:
        X, obs_date, target_date_str, latest_obs, source_label = (
            await _fetch_live_recent_feature_vector(
                request.latitude, request.longitude, external_client=http_client
            )
        )

    thresholds = config["classification_thresholds"]
    xgb_thr = float(thresholds["rain_clf_xgb"])
    rf_thr = float(thresholds["rain_clf_rf"])

    t0 = time.perf_counter()
    xgb_prob = round(float(models["rain_clf_xgb"].predict_proba(X)[0, 1]), 4)
    rf_prob = round(float(models["rain_clf_rf"].predict_proba(X)[0, 1]), 4)
    rf_rain_mm = round(max(0.0, float(models["rain_reg_rf"].predict(X)[0])), 2)
    xgb_rain_mm = round(max(0.0, float(models["rain_reg_xgb"].predict(X)[0])), 2)
    inference_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    return MLRainfallPredictResponse(
        location_name="Chennai, India",
        latitude=request.latitude,
        longitude=request.longitude,
        distance_from_training_center_km=distance_km,
        input_source=request.input_source,
        input_data_label=source_label,
        observation_date=obs_date,
        target_date=target_date_str,
        primary_occurrence_model="XGBoost Classifier (CPU hist)",
        xgboost_rain_probability=xgb_prob,
        xgboost_rain_likely=xgb_prob >= xgb_thr,
        xgboost_threshold=xgb_thr,
        random_forest_rain_probability=rf_prob,
        random_forest_rain_likely=rf_prob >= rf_thr,
        random_forest_threshold=rf_thr,
        primary_regression_model="Random Forest Regressor (experimental)",
        random_forest_predicted_rain_mm=rf_rain_mm,
        xgboost_predicted_rain_mm=xgb_rain_mm,
        actual_rain_mm=actual_rain_mm,
        actual_rain_occurred=actual_rain_occurred,
        latest_observation=latest_obs,
        holdout_model_metrics={
            "occurrence": summary["holdout_test_metrics"]["rainfall_occurrence_ge_1mm"],
            "regression": summary["holdout_test_metrics"]["rainfall_regression"],
        },
        regression_uncertainty_warning=RAINFALL_REGRESSION_WARNING,
        inference_time_ms=inference_ms,
        disclaimer=EXPERIMENTAL_DISCLAIMER,
    )
