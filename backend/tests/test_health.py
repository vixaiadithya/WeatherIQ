"""Smoke tests for the WeatherIQ health check endpoint."""

from fastapi.testclient import TestClient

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
