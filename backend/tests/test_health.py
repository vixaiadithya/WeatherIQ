"""Smoke tests for the WeatherIQ health check and CORS configuration."""

from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.core.config import Settings
from app.main import app


def test_health_check_returns_ok() -> None:
    """Ensure /api/v1/health responds with HTTP 200 and connected database."""
    with TestClient(app) as client:
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"
    assert payload["app_name"] == "WeatherIQ API"
    assert "timestamp" in payload


def test_cors_settings_normalize_origins_and_expose_content_disposition() -> None:
    """Ensure CORS origins normalize cleanly and Content-Disposition is exposed for exports."""
    parsed = Settings(
        BACKEND_CORS_ORIGINS='["https://weatheriq.vercel.app/", "http://localhost:5173/"]',
    )
    assert parsed.BACKEND_CORS_ORIGINS == [
        "https://weatheriq.vercel.app",
        "http://localhost:5173",
    ]

    with TestClient(app) as client:
        response = client.get(
            "/api/v1/records/export?format=json",
            headers={"Origin": "http://localhost:5173"},
        )

    assert response.status_code == 200
    exposed = response.headers.get("access-control-expose-headers", "")
    assert "Content-Disposition" in exposed


def test_database_outage_is_reported_without_connection_details() -> None:
    with TestClient(app) as client:
        with patch("app.api.routes.health.check_db_connection", return_value=False):
            health = client.get("/api/v1/health")

        with patch(
            "app.api.routes.records.list_weather_records",
            side_effect=OperationalError(None, None, Exception("private diagnostic")),
        ):
            records = client.get("/api/v1/records")

    assert health.status_code == 503
    assert health.json()["database"] == "disconnected"
    assert records.status_code == 503
    assert records.json()["code"] == "database_unavailable"
    assert "private diagnostic" not in records.text
