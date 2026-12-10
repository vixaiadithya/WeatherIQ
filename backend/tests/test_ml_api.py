"""Integration tests for FastAPI /api/v1/ml/* status, metadata, metrics, and predictions."""

from __future__ import annotations

from datetime import date, timedelta
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.ml.predict import MLRuntimeUnavailableError


def test_ml_status_models_and_metrics_endpoints() -> None:
    """Verify ML metadata, status, and holdout evaluation endpoints respond cleanly."""
    with TestClient(app) as client:
        status_resp = client.get("/api/v1/ml/status")
        models_resp = client.get("/api/v1/ml/models")
        metrics_resp = client.get("/api/v1/ml/metrics?series_days=90")

    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["service_status"] == "ready"
    assert isinstance(status_data["models_loaded_in_memory"], bool)
    assert status_data["trained_location"] == "Chennai, India"
    assert "NOT official" in status_data["disclaimer"]

    assert models_resp.status_code == 200
    models_data = models_resp.json()
    assert models_data["feature_count"] == 34
    assert len(models_data["models"]) == 6

    assert metrics_resp.status_code == 200
    metrics_data = metrics_resp.json()
    assert len(metrics_data["holdout_series"]["temperature"]) == 90
    assert len(metrics_data["holdout_series"]["rainfall"]) == 90
    assert "xgboost" in metrics_data["holdout_test_metrics"]["temperature"]
    assert "random_forest" in metrics_data["holdout_test_metrics"]["temperature"]


def test_ml_predict_temperature_and_rainfall_era5_backtest() -> None:
    """Verify Chennai ERA5 historical backtest predictions return actual-vs-predicted values."""
    payload = {
        "city": "Chennai",
        "latitude": 13.0878,
        "longitude": 80.2785,
        "input_source": "era5_historical",
        "target_date": "2024-11-15",
    }
    with TestClient(app) as client:
        temp_resp = client.post("/api/v1/ml/predict/temperature", json=payload)
        rain_resp = client.post("/api/v1/ml/predict/rainfall", json=payload)

    assert temp_resp.status_code == 200
    t_data = temp_resp.json()
    assert t_data["target_date"] == "2024-11-15"
    assert t_data["observation_date"] == "2024-11-14"
    assert t_data["actual_temp_c"] is not None
    assert "ERA5" in t_data["input_data_label"]
    assert 15.0 <= t_data["xgboost_predicted_temp_c"] <= 45.0
    assert 15.0 <= t_data["random_forest_predicted_temp_c"] <= 45.0

    assert rain_resp.status_code == 200
    r_data = rain_resp.json()
    assert r_data["target_date"] == "2024-11-15"
    assert 0.0 <= r_data["xgboost_rain_probability"] <= 1.0
    assert 0.0 <= r_data["random_forest_rain_probability"] <= 1.0
    assert r_data["random_forest_predicted_rain_mm"] >= 0.0
    assert "uncertainty" in r_data["regression_uncertainty_warning"].lower()


def test_ml_predict_rejects_unsupported_cities_and_invalid_dates() -> None:
    """Verify non-Chennai locations return 422 unsupported_ml_location rather than guessing."""
    unsupported_payload = {
        "city": "London",
        "latitude": 51.5074,
        "longitude": -0.1278,
        "input_source": "era5_historical",
        "target_date": "2024-11-15",
    }
    invalid_date_payload = {
        "city": "Chennai",
        "latitude": 13.0878,
        "longitude": 80.2785,
        "input_source": "era5_historical",
        "target_date": "2010-01-01",
    }
    with TestClient(app) as client:
        city_resp = client.post("/api/v1/ml/predict/temperature", json=unsupported_payload)
        rain_city_resp = client.post("/api/v1/ml/predict/rainfall", json=unsupported_payload)
        date_resp = client.post("/api/v1/ml/predict/temperature", json=invalid_date_payload)

    assert city_resp.status_code == 422
    assert city_resp.json()["code"] == "unsupported_ml_location"
    assert rain_city_resp.status_code == 422
    assert rain_city_resp.json()["code"] == "unsupported_ml_location"
    assert date_resp.status_code == 422
    assert date_resp.json()["code"] == "invalid_ml_backtest_date"


def test_ml_predict_live_recent_window_with_mocked_open_meteo() -> None:
    """Verify live_recent_window constructs 14+ day features from Open-Meteo forecast payload."""
    base_day = date(2026, 11, 20)
    times = [(base_day + timedelta(days=i)).isoformat() for i in range(18)]
    mock_payload = {
        "latitude": 13.0878,
        "longitude": 80.2785,
        "daily": {
            "time": times,
            "temperature_2m_mean": [27.5 + (i % 3) * 0.2 for i in range(18)],
            "temperature_2m_max": [30.2 + (i % 3) * 0.2 for i in range(18)],
            "temperature_2m_min": [24.8 + (i % 3) * 0.2 for i in range(18)],
            "relative_humidity_2m_mean": [76.0 for _ in range(18)],
            "pressure_msl_mean": [1012.0 for _ in range(18)],
            "wind_speed_10m_max": [16.5 for _ in range(18)],
            "wind_speed_10m_mean": [11.2 for _ in range(18)],
            "wind_direction_10m_dominant": [45.0 for _ in range(18)],
            "cloud_cover_mean": [52.0 for _ in range(18)],
            "precipitation_sum": [0.4 if i % 4 == 0 else 0.0 for i in range(18)],
        },
    }

    transport = httpx.MockTransport(lambda _req: httpx.Response(200, json=mock_payload))

    class MockAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs):
            kwargs["transport"] = transport
            super().__init__(*args, **kwargs)

    req_body = {
        "city": "Chennai",
        "latitude": 13.0878,
        "longitude": 80.2785,
        "input_source": "live_recent_window",
    }

    with patch("app.ml.predict.httpx.AsyncClient", MockAsyncClient):
        with TestClient(app) as client:
            temp_resp = client.post("/api/v1/ml/predict/temperature", json=req_body)
            rain_resp = client.post("/api/v1/ml/predict/rainfall", json=req_body)

    assert temp_resp.status_code == 200
    assert "Live Forecast/Recent" in temp_resp.json()["input_data_label"]
    assert temp_resp.json()["observation_date"] == times[-1]
    assert rain_resp.status_code == 200
    assert 0.0 <= rain_resp.json()["xgboost_rain_probability"] <= 1.0


def test_ml_handles_missing_models_gracefully() -> None:
    """Verify missing serialized model artifacts map cleanly to HTTP 503."""
    req_body = {
        "city": "Chennai",
        "latitude": 13.0878,
        "longitude": 80.2785,
        "input_source": "era5_historical",
        "target_date": "2024-11-15",
    }
    with patch(
        "app.ml.predict.load_cached_models",
        side_effect=MLRuntimeUnavailableError("Models missing", code="ml_models_missing"),
    ):
        with TestClient(app) as client:
            resp = client.post("/api/v1/ml/predict/temperature", json=req_body)

    assert resp.status_code == 503
    assert resp.json()["code"] == "ml_models_missing"
