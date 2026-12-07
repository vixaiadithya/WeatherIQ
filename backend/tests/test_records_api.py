"""Integration tests for Phase 3 CRUD lifecycle, persistence, error rollback, and CSV/JSON exports."""

import csv
import io
from collections.abc import Generator
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.api.routes.weather import get_weather_service
from app.core.config import Settings
from app.db.session import get_db, init_db
from app.main import create_app
from app.services.open_meteo import OpenMeteoService


def _mock_open_meteo_handler(request: httpx.Request) -> httpx.Response:
    """Deterministic Open-Meteo transport handler for CRUD integration tests."""
    url = str(request.url)
    if "geocoding-api.open-meteo.com" in url:
        name = request.url.params.get("name", "")
        if "Chennai" in name:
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
                            "admin1": "Tamil Nadu",
                            "timezone": "Asia/Kolkata",
                        }
                    ]
                },
            )
        if "New York" in name:
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": 5128581,
                            "name": "New York",
                            "latitude": 40.71427,
                            "longitude": -74.00597,
                            "country": "United States",
                            "admin1": "New York",
                            "timezone": "America/New_York",
                        }
                    ]
                },
            )
        return httpx.Response(200, json={"results": []})

    if "archive-api.open-meteo.com" in url:
        return httpx.Response(
            200,
            json={
                "latitude": 13.08,
                "longitude": 80.27,
                "timezone": "Asia/Kolkata",
                "daily": {
                    "time": ["2026-11-01", "2026-11-02"],
                    "weather_code": [51, 63],
                    "temperature_2m_max": [30.9, 26.7],
                    "temperature_2m_min": [25.2, 24.4],
                    "temperature_2m_mean": [27.9, 25.3],
                    "precipitation_sum": [0.6, 34.8],
                },
            },
        )

    if "forecast_days" in request.url.params:
        return httpx.Response(
            200,
            json={
                "latitude": 40.71,
                "longitude": -74.01,
                "timezone": "America/New_York",
                "daily": {
                    "time": ["2026-12-07", "2026-12-08"],
                    "weather_code": [0, 2],
                    "temperature_2m_max": [8.5, 9.2],
                    "temperature_2m_min": [1.2, 2.0],
                    "sunrise": ["2026-12-07T07:06", "2026-12-08T07:07"],
                    "sunset": ["2026-12-07T16:28", "2026-12-08T16:28"],
                    "uv_index_max": [2.1, 2.4],
                    "precipitation_sum": [0.0, 0.4],
                    "precipitation_probability_max": [5, 20],
                },
                "hourly": {
                    "time": ["2026-12-07T00:00"],
                    "temperature_2m": [3.4],
                    "precipitation": [0.0],
                    "precipitation_probability": [5],
                    "weather_code": [0],
                },
            },
        )

    return httpx.Response(
        200,
        json={
            "latitude": 13.08,
            "longitude": 80.27,
            "timezone": "Asia/Kolkata",
            "current": {
                "time": "2026-12-07T23:15",
                "temperature_2m": 25.0,
                "relative_humidity_2m": 75.0,
                "apparent_temperature": 27.3,
                "is_day": 0,
                "precipitation": 0.0,
                "weather_code": 2,
                "pressure_msl": 1014.4,
                "wind_speed_10m": 11.6,
                "wind_direction_10m": 35.0,
            },
        },
    )


def _build_client_for_db(
    db_path: Path,
    handler=_mock_open_meteo_handler,
    *,
    max_retries: int = 1,
) -> tuple[TestClient, object]:
    app = create_app()
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    init_db(target_engine=engine)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = OpenMeteoService(
        settings=Settings(
            HTTP_TIMEOUT_SECONDS=2.0,
            HTTP_MAX_RETRIES=max_retries,
            HTTP_RETRY_BACKOFF_SECONDS=0.0,
        ),
        client=async_client,
    )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_weather_service] = lambda: service
    return TestClient(app), engine


def test_full_crud_lifecycle_and_restart_persistence(tmp_path: Path) -> None:
    """Verify CREATE, READ (list/filter/sort/detail), PATCH, persistence across restart, and DELETE."""
    db_path = tmp_path / "crud_lifecycle.db"
    client, engine = _build_client_for_db(db_path)

    with client:
        # CREATE current record for Chennai
        create_resp = client.post(
            "/api/v1/records",
            json={
                "location_name": "Chennai",
                "query_type": "current",
                "notes": "Initial current weather",
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.json()
        record_id = created["id"]
        assert created["resolved_name"] == "Chennai, Tamil Nadu"
        assert created["country"] == "India"
        assert created["weather_snapshot_json"]["temperature_c"] == pytest.approx(25.0)

        # CREATE forecast record for New York
        ny_resp = client.post(
            "/api/v1/records",
            json={
                "location_name": "New York",
                "query_type": "forecast",
                "notes": "NYC trip forecast",
            },
        )
        assert ny_resp.status_code == 201

        # READ list with search, filter, sort, pagination
        list_resp = client.get(
            "/api/v1/records",
            params={
                "search": "India",
                "query_type": "current",
                "sort_by": "location_name",
                "sort_order": "asc",
                "page": 1,
                "page_size": 10,
            },
        )
        assert list_resp.status_code == 200
        list_data = list_resp.json()
        assert list_data["total"] == 1
        assert list_data["items"][0]["id"] == record_id

        # PARTIAL UPDATE (notes only -> keeps existing snapshot)
        patch_notes = client.patch(
            f"/api/v1/records/{record_id}",
            json={"notes": "Updated note only"},
        )
        assert patch_notes.status_code == 200
        assert patch_notes.json()["notes"] == "Updated note only"

        # UPDATE query_type + dates -> fetches fresh Open-Meteo historical data
        patch_hist = client.patch(
            f"/api/v1/records/{record_id}",
            json={
                "query_type": "historical",
                "start_date": "2026-11-01",
                "end_date": "2026-11-02",
            },
        )
        assert patch_hist.status_code == 200
        hist_body = patch_hist.json()
        assert hist_body["query_type"] == "historical"
        assert hist_body["weather_snapshot_json"]["data_kind"] == "historical_reanalysis"

    engine.dispose()

    # Simulate backend restart with a brand-new FastAPI app + SQLAlchemy engine on the same SQLite file
    restarted_client, restarted_engine = _build_client_for_db(db_path)
    try:
        with restarted_client:
            persisted_resp = restarted_client.get(f"/api/v1/records/{record_id}")
            assert persisted_resp.status_code == 200
            persisted = persisted_resp.json()
            assert persisted["notes"] == "Updated note only"
            assert persisted["query_type"] == "historical"
            assert persisted["start_date"] == "2026-11-01"

            # DELETE
            del_resp = restarted_client.delete(f"/api/v1/records/{record_id}")
            assert del_resp.status_code == 200
            assert del_resp.json()["deleted"] is True

            # Verify deleted record returns 404
            missing_resp = restarted_client.get(f"/api/v1/records/{record_id}")
            assert missing_resp.status_code == 404
            assert missing_resp.json()["code"] == "record_not_found"
    finally:
        restarted_engine.dispose()


def test_precise_location_requires_explicit_consent(tmp_path: Path) -> None:
    """Precise device coordinates must be rejected unless location_consent=true."""
    client, engine = _build_client_for_db(tmp_path / "consent.db")
    try:
        with client:
            denied = client.post(
                "/api/v1/records",
                json={
                    "location_name": "Current Device Location",
                    "latitude": 13.08,
                    "longitude": 80.27,
                    "query_type": "current",
                    "is_precise_location": True,
                    "location_consent": False,
                },
            )
            assert denied.status_code == 403
            assert denied.json()["code"] == "location_consent_required"

            allowed = client.post(
                "/api/v1/records",
                json={
                    "location_name": "Current Device Location",
                    "latitude": 13.08,
                    "longitude": 80.27,
                    "query_type": "current",
                    "is_precise_location": True,
                    "location_consent": True,
                },
            )
            assert allowed.status_code == 201
            assert allowed.json()["latitude"] == pytest.approx(13.08)
    finally:
        engine.dispose()


def test_failed_api_on_patch_preserves_existing_record(tmp_path: Path) -> None:
    """If Open-Meteo fails during PATCH, the existing SQLite record remains untouched."""
    db_path = tmp_path / "preserve_on_error.db"
    client, engine = _build_client_for_db(db_path)
    with client:
        created = client.post(
            "/api/v1/records",
            json={"location_name": "Chennai", "query_type": "current", "notes": "Keep me"},
        ).json()
        record_id = created["id"]
    engine.dispose()

    def failing_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": True})

    fail_client, fail_engine = _build_client_for_db(db_path, handler=failing_handler, max_retries=0)
    try:
        with fail_client:
            patch_resp = fail_client.patch(
                f"/api/v1/records/{record_id}",
                json={"location_name": "New York", "notes": "Should not persist"},
            )
            assert patch_resp.status_code == 503

            after_resp = fail_client.get(f"/api/v1/records/{record_id}")
            assert after_resp.status_code == 200
            after_data = after_resp.json()
            assert after_data["location_name"] == "Chennai"
            assert after_data["notes"] == "Keep me"
            assert after_data["latitude"] == pytest.approx(13.08784)
    finally:
        fail_engine.dispose()


def test_csv_and_json_exports_and_formula_injection_protection(tmp_path: Path) -> None:
    """Verify CSV/JSON downloads, selected IDs filtering, units, headers, and formula sanitization."""
    client, engine = _build_client_for_db(tmp_path / "export.db")
    try:
        with client:
            r1 = client.post(
                "/api/v1/records",
                json={
                    "location_name": "Chennai",
                    "query_type": "current",
                    "notes": "=CMD('calc')",
                },
            ).json()
            r2 = client.post(
                "/api/v1/records",
                json={
                    "location_name": "New York",
                    "query_type": "forecast",
                    "notes": "+1+1 formula test",
                },
            ).json()

            # Export all as CSV
            csv_resp = client.get("/api/v1/records/export", params={"format": "csv"})
            assert csv_resp.status_code == 200
            assert csv_resp.headers["content-type"].startswith("text/csv")
            assert 'attachment; filename="weatheriq_records_' in csv_resp.headers["content-disposition"]
            assert csv_resp.headers["content-disposition"].endswith('.csv"')

            rows = list(csv.DictReader(io.StringIO(csv_resp.text)))
            assert len(rows) == 2
            notes_by_loc = {row["location_name"]: row["notes"] for row in rows}
            assert notes_by_loc["Chennai"] == "'=CMD('calc')"
            assert notes_by_loc["New York"] == "'+1+1 formula test"
            ny_row = next(row for row in rows if row["location_name"] == "New York")
            # Negative numeric coordinates must remain unquoted numbers
            assert float(ny_row["longitude_deg"]) == pytest.approx(-74.00597)
            assert float(ny_row["temp_max_c"]) == pytest.approx(9.2)

            # Export selected ID as JSON
            json_resp = client.get(
                "/api/v1/records/export",
                params={"format": "json", "ids": str(r1["id"])},
            )
            assert json_resp.status_code == 200
            assert json_resp.headers["content-type"].startswith("application/json")
            assert json_resp.headers["content-disposition"].endswith('.json"')
            exported = json_resp.json()
            assert exported["count"] == 1
            assert exported["units"]["temperature_c"] == "°C"
            assert exported["records"][0]["id"] == r1["id"]
            assert exported["records"][0]["weather_summary"]["temperature_c"] == pytest.approx(25.0)

            # Invalid export IDs format
            bad_ids = client.get("/api/v1/records/export", params={"format": "csv", "ids": "abc"})
            assert bad_ids.status_code == 422

            # Nonexistent export IDs
            missing_ids = client.get(
                "/api/v1/records/export", params={"format": "json", "ids": "9999"}
            )
            assert missing_ids.status_code == 404
    finally:
        engine.dispose()


def test_invalid_inputs_nonexistent_records_and_db_rollback(tmp_path: Path) -> None:
    """Verify 404s, 422s, and SQLAlchemy rollback on commit failures."""
    client, engine = _build_client_for_db(tmp_path / "errors.db")
    try:
        with client:
            assert client.get("/api/v1/records/9999").status_code == 404
            assert client.patch("/api/v1/records/9999", json={"notes": "x"}).status_code == 404
            assert client.delete("/api/v1/records/9999").status_code == 404

            # Invalid empty location and invalid historical dates
            assert (
                client.post(
                    "/api/v1/records",
                    json={"location_name": "   ", "query_type": "current"},
                ).status_code
                == 422
            )
            assert (
                client.post(
                    "/api/v1/records",
                    json={"location_name": "Chennai", "query_type": "historical"},
                ).status_code
                == 422
            )
            # Unknown city resolved via geocoder returns 404
            assert (
                client.post(
                    "/api/v1/records",
                    json={"location_name": "AtlantisUnknownPlace", "query_type": "current"},
                ).status_code
                == 404
            )

            # Database failure triggers rollback and returns structured 500
            with patch.object(Session, "commit", side_effect=SQLAlchemyError("disk I/O error")):
                db_fail = client.post(
                    "/api/v1/records",
                    json={"location_name": "Chennai", "query_type": "current"},
                )
            assert db_fail.status_code == 500
            assert db_fail.json()["code"] == "database_error"

            # Verify Swagger OpenAPI exposes CRUD + export routes
            openapi = client.get("/openapi.json").json()
            paths = openapi["paths"]
            assert "/api/v1/records" in paths
            assert "/api/v1/records/export" in paths
            assert "/api/v1/records/{record_id}" in paths
    finally:
        engine.dispose()
