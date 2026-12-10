"""Tests for the standalone low-memory ML FastAPI entrypoint (ml_main.py)."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.ml.predict import _MODEL_CACHE, _MODEL_LOAD_TIMES_MS
from app.ml_main import create_ml_app


def test_ml_main_lazy_startup_cors_and_predictions_without_database(monkeypatch) -> None:
    """Verify ml_main starts lazily without DB, enforces CORS, and loads only requested models."""
    monkeypatch.setenv("DATABASE_URL", "invalid://should-not-be-used")
    monkeypatch.setenv("BACKEND_CORS_ORIGINS", "https://weatheriq.vercel.app")
    get_settings.cache_clear()
    _MODEL_CACHE.clear()
    _MODEL_LOAD_TIMES_MS.clear()

    try:
        ml_app = create_ml_app()
        with TestClient(ml_app) as client:
            health_before = client.get(
                "/api/v1/health",
                headers={"Origin": "https://weatheriq.vercel.app"},
            )
            root_health = client.get("/health")
            status_before = client.get("/api/v1/ml/status")

            assert health_before.status_code == 200
            assert (
                health_before.headers.get("access-control-allow-origin")
                == "https://weatheriq.vercel.app"
            )
            assert health_before.json()["status"] == "ok"
            # Lazy loading: zero models in memory until first prediction
            assert health_before.json()["models_loaded"] is False
            assert root_health.status_code == 200
            assert status_before.status_code == 200
            assert status_before.json()["models_loaded_in_memory"] is False

            # Temperature prediction loads ONLY temperature models
            temp_resp = client.post(
                "/api/v1/ml/predict/temperature",
                json={
                    "city": "Chennai",
                    "latitude": 13.0878,
                    "longitude": 80.2785,
                    "input_source": "era5_historical",
                    "target_date": "2024-11-15",
                },
            )
            assert temp_resp.status_code == 200
            assert temp_resp.json()["actual_temp_c"] == 26.9
            assert temp_resp.json()["xgboost_predicted_temp_c"] == 27.02
            assert temp_resp.json()["random_forest_predicted_temp_c"] == 26.97
            assert set(_MODEL_CACHE.keys()) == {"temp_xgb", "temp_rf"}

            # Rainfall prediction lazily loads rainfall models
            rain_resp = client.post(
                "/api/v1/ml/predict/rainfall",
                json={
                    "city": "Chennai",
                    "latitude": 13.0878,
                    "longitude": 80.2785,
                    "input_source": "era5_historical",
                    "target_date": "2024-11-15",
                },
            )
            assert rain_resp.status_code == 200
            assert rain_resp.json()["xgboost_rain_probability"] == 0.9203
            assert rain_resp.json()["random_forest_predicted_rain_mm"] == 11.52

            bad_city = client.post(
                "/api/v1/ml/predict/temperature",
                json={
                    "city": "London",
                    "latitude": 51.5074,
                    "longitude": -0.1278,
                    "input_source": "era5_historical",
                    "target_date": "2024-11-15",
                },
            )
            assert bad_city.status_code == 422
            assert bad_city.json()["code"] == "unsupported_ml_location"
    finally:
        get_settings.cache_clear()


def test_ml_main_concurrent_inference_returns_consistent_results(monkeypatch) -> None:
    """Verify concurrent lazy loading and inference stay consistent and thread-safe."""
    monkeypatch.setenv("DATABASE_URL", "")
    get_settings.cache_clear()
    _MODEL_CACHE.clear()
    _MODEL_LOAD_TIMES_MS.clear()

    ml_app = create_ml_app()
    payload = {
        "city": "Chennai",
        "latitude": 13.0878,
        "longitude": 80.2785,
        "input_source": "era5_historical",
        "target_date": "2024-11-15",
    }

    with TestClient(ml_app) as client:
        def _worker(_idx: int):
            r1 = client.post("/api/v1/ml/predict/temperature", json=payload)
            r2 = client.post("/api/v1/ml/predict/rainfall", json=payload)
            return r1.status_code, r1.json(), r2.status_code, r2.json()

        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(_worker, range(12)))

    for s1, j1, s2, j2 in results:
        assert s1 == 200 and s2 == 200
        assert j1["xgboost_predicted_temp_c"] == 27.02
        assert j1["random_forest_predicted_temp_c"] == 26.97
        assert j2["xgboost_rain_probability"] == 0.9203
        assert j2["random_forest_predicted_rain_mm"] == 11.52
