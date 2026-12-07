"""Mocked unit and API endpoint tests for OpenMeteoService and /api/v1/weather."""

from collections.abc import Callable
from datetime import date, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes.weather import get_weather_service
from app.core.config import Settings
from app.main import app
from app.services.open_meteo import OpenMeteoService


def _test_settings(*, max_retries: int = 2) -> Settings:
    return Settings(
        HTTP_TIMEOUT_SECONDS=2.0,
        HTTP_MAX_RETRIES=max_retries,
        HTTP_RETRY_BACKOFF_SECONDS=0.0,
    )


def _override_service(
    handler: Callable[[httpx.Request], httpx.Response],
    *,
    max_retries: int = 2,
) -> httpx.AsyncClient:
    transport = httpx.MockTransport(handler)
    async_client = httpx.AsyncClient(transport=transport)
    service = OpenMeteoService(
        settings=_test_settings(max_retries=max_retries),
        client=async_client,
    )
    app.dependency_overrides[get_weather_service] = lambda: service
    return async_client


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    yield
    app.dependency_overrides.clear()


def test_geocode_ambiguous_city_returns_matches() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert "geocoding-api.open-meteo.com" in str(request.url)
        return httpx.Response(
            200,
            json={
                "results": [
                    {
                        "id": 1264527,
                        "name": "Chennai",
                        "latitude": 13.08784,
                        "longitude": 80.27847,
                        "country": "India",
                        "country_code": "IN",
                        "admin1": "Tamil Nadu",
                        "timezone": "Asia/Kolkata",
                        "population": 4681087,
                    },
                    {
                        "id": 9999999,
                        "name": "Chennai Suburb",
                        "latitude": 13.12,
                        "longitude": 80.21,
                        "country": "India",
                        "country_code": "IN",
                        "admin1": "Tamil Nadu",
                    },
                ]
            },
        )

    _override_service(handler)
    with TestClient(app) as client:
        response = client.get("/api/v1/weather/geocode", params={"q": "Chennai"})

    assert response.status_code == 200
    body = response.json()
    assert body["count"] == 2
    assert body["ambiguous"] is True
    assert body["results"][0]["name"] == "Chennai"
    assert body["results"][0]["admin1"] == "Tamil Nadu"
    assert body["results"][0]["country"] == "India"


def test_geocode_direct_coordinates_and_invalid_coordinates() -> None:
    called = False

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={})

    _override_service(handler)
    with TestClient(app) as client:
        ok_resp = client.get("/api/v1/weather/geocode", params={"q": "13.08, 80.27"})
        bad_resp = client.get("/api/v1/weather/geocode", params={"q": "120.0, 80.27"})

    assert not called
    assert ok_resp.status_code == 200
    assert ok_resp.json()["results"][0]["source"] == "direct-coordinates"
    assert ok_resp.json()["results"][0]["latitude"] == pytest.approx(13.08)
    assert bad_resp.status_code == 422


def test_geocode_unknown_city_returns_404() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"generationtime_ms": 0.4})

    _override_service(handler)
    with TestClient(app) as client:
        response = client.get("/api/v1/weather/geocode", params={"q": "AtlantisUnknownCity"})

    assert response.status_code == 404
    assert response.json()["code"] == "location_not_found"


def test_current_weather_maps_fields_and_rejects_bad_coords() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "latitude": 13.08,
                "longitude": 80.27,
                "timezone": "Asia/Kolkata",
                "timezone_abbreviation": "IST",
                "elevation": 14.0,
                "current": {
                    "time": "2026-12-07T23:00",
                    "temperature_2m": 27.4,
                    "relative_humidity_2m": 78,
                    "apparent_temperature": 31.1,
                    "is_day": 0,
                    "precipitation": 0.0,
                    "weather_code": 2,
                    "pressure_msl": 1012.3,
                    "wind_speed_10m": 11.2,
                    "wind_direction_10m": 45,
                },
            },
        )

    _override_service(handler)
    with TestClient(app) as client:
        ok_resp = client.get("/api/v1/weather/current", params={"lat": 13.08, "lon": 80.27})
        bad_resp = client.get("/api/v1/weather/current", params={"lat": 95.0, "lon": 80.27})

    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["temperature_c"] == pytest.approx(27.4)
    assert data["feels_like_c"] == pytest.approx(31.1)
    assert data["humidity_percent"] == 78
    assert data["wind_speed_kmh"] == pytest.approx(11.2)
    assert data["wind_direction_deg"] == 45
    assert data["pressure_hpa"] == pytest.approx(1012.3)
    assert data["weather_code"] == 2
    assert data["condition"] == "Partly cloudy"
    assert data["is_day"] is False
    assert bad_resp.status_code == 422


def test_forecast_returns_5_days_hourly_and_timezone() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "latitude": 13.08,
                "longitude": 80.27,
                "timezone": "Asia/Kolkata",
                "timezone_abbreviation": "IST",
                "daily": {
                    "time": [
                        "2026-12-07",
                        "2026-12-08",
                        "2026-12-09",
                        "2026-12-10",
                        "2026-12-11",
                    ],
                    "weather_code": [1, 2, 61, 3, 0],
                    "temperature_2m_max": [30.1, 29.8, 28.4, 29.0, 30.5],
                    "temperature_2m_min": [23.5, 23.1, 22.9, 23.0, 23.4],
                    "sunrise": ["2026-12-07T06:18"] * 5,
                    "sunset": ["2026-12-07T17:42"] * 5,
                    "uv_index_max": [7.2, 6.8, 5.1, 6.5, 7.5],
                    "precipitation_sum": [0.0, 0.2, 6.4, 0.0, 0.0],
                    "precipitation_probability_max": [10, 25, 80, 15, 5],
                },
                "hourly": {
                    "time": ["2026-12-07T00:00", "2026-12-07T01:00"],
                    "temperature_2m": [25.2, 24.8],
                    "precipitation": [0.0, 0.0],
                    "precipitation_probability": [5, 5],
                    "weather_code": [1, 1],
                },
            },
        )

    _override_service(handler)
    with TestClient(app) as client:
        ok_resp = client.get(
            "/api/v1/weather/forecast", params={"lat": 13.08, "lon": 80.27, "days": 5}
        )
        bad_days = client.get(
            "/api/v1/weather/forecast", params={"lat": 13.08, "lon": 80.27, "days": 8}
        )

    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["timezone"] == "Asia/Kolkata"
    assert len(body["daily"]) == 5
    assert body["daily"][2]["condition"] == "Slight rain"
    assert body["daily"][0]["uv_index_max"] == pytest.approx(7.2)
    assert len(body["hourly"]) == 2
    assert bad_days.status_code == 422


def test_historical_weather_handles_archive_lag_and_invalid_dates() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "latitude": 13.08,
                "longitude": 80.27,
                "timezone": "Asia/Kolkata",
                "timezone_abbreviation": "IST",
                "daily": {
                    "time": ["2026-11-01", "2026-11-02"],
                    "weather_code": [3, None],
                    "temperature_2m_max": [30.2, None],
                    "temperature_2m_min": [24.1, None],
                    "temperature_2m_mean": [27.0, None],
                    "precipitation_sum": [1.4, None],
                },
            },
        )

    _override_service(handler)
    with TestClient(app) as client:
        ok_resp = client.get(
            "/api/v1/weather/historical",
            params={
                "lat": 13.08,
                "lon": 80.27,
                "start_date": "2026-11-01",
                "end_date": "2026-11-02",
            },
        )
        reversed_resp = client.get(
            "/api/v1/weather/historical",
            params={
                "lat": 13.08,
                "lon": 80.27,
                "start_date": "2026-11-07",
                "end_date": "2026-11-01",
            },
        )
        future_end = (date.today() + timedelta(days=3)).isoformat()
        future_resp = client.get(
            "/api/v1/weather/historical",
            params={
                "lat": 13.08,
                "lon": 80.27,
                "start_date": "2026-11-01",
                "end_date": future_end,
            },
        )

    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["data_kind"] == "historical_reanalysis"
    assert "1 day(s)" in body["archive_note"]
    assert reversed_resp.status_code == 422
    assert future_resp.status_code == 422


def test_historical_all_null_returns_unavailable_404() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "latitude": 13.08,
                "longitude": 80.27,
                "timezone": "Asia/Kolkata",
                "daily": {
                    "time": ["2026-12-06"],
                    "weather_code": [None],
                    "temperature_2m_max": [None],
                    "temperature_2m_min": [None],
                    "temperature_2m_mean": [None],
                    "precipitation_sum": [None],
                },
            },
        )

    _override_service(handler)
    with TestClient(app) as client:
        resp = client.get(
            "/api/v1/weather/historical",
            params={
                "lat": 13.08,
                "lon": 80.27,
                "start_date": "2026-12-06",
                "end_date": "2026-12-06",
            },
        )

    assert resp.status_code == 404
    assert resp.json()["code"] == "historical_data_unavailable"


def test_retries_transient_503_then_succeeds() -> None:
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts < 2:
            return httpx.Response(503, json={"error": True})
        return httpx.Response(
            200,
            json={
                "latitude": 13.08,
                "longitude": 80.27,
                "timezone": "Asia/Kolkata",
                "current": {
                    "time": "2026-12-07T23:00",
                    "temperature_2m": 28.0,
                    "weather_code": 0,
                },
            },
        )

    _override_service(handler, max_retries=2)
    with TestClient(app) as client:
        resp = client.get("/api/v1/weather/current", params={"lat": 13.08, "lon": 80.27})

    assert attempts == 2
    assert resp.status_code == 200
    assert resp.json()["condition"] == "Clear sky"


def test_handles_timeout_rate_limit_and_malformed_json() -> None:
    def timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    _override_service(timeout_handler, max_retries=1)
    with TestClient(app) as client:
        timeout_resp = client.get("/api/v1/weather/current", params={"lat": 13.08, "lon": 80.27})
    assert timeout_resp.status_code == 504
    assert timeout_resp.json()["code"] == "upstream_timeout"

    def rate_limit_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"reason": "Too many requests"})

    _override_service(rate_limit_handler, max_retries=1)
    with TestClient(app) as client:
        rate_resp = client.get("/api/v1/weather/current", params={"lat": 13.08, "lon": 80.27})
    assert rate_resp.status_code == 429
    assert rate_resp.json()["code"] == "upstream_rate_limited"

    def invalid_json_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"not-valid-json")

    _override_service(invalid_json_handler, max_retries=0)
    with TestClient(app) as client:
        bad_json_resp = client.get("/api/v1/weather/current", params={"lat": 13.08, "lon": 80.27})
    assert bad_json_resp.status_code == 502
    assert bad_json_resp.json()["code"] == "upstream_service_error"


def test_swagger_openapi_includes_weather_endpoints() -> None:
    with TestClient(app) as client:
        docs_resp = client.get("/docs")
        openapi_resp = client.get("/openapi.json")

    assert docs_resp.status_code == 200
    assert openapi_resp.status_code == 200
    paths = openapi_resp.json()["paths"]
    assert "/api/v1/weather/geocode" in paths
    assert "/api/v1/weather/current" in paths
    assert "/api/v1/weather/forecast" in paths
    assert "/api/v1/weather/historical" in paths
    assert "Open-Meteo" in openapi_resp.json()["info"]["description"]
