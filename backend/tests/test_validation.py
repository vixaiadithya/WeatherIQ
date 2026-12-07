"""Input validation tests for WeatherRecord Pydantic schemas."""

from datetime import date, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from app.schemas.weather_record import (
    MAX_FORECAST_HORIZON_DAYS,
    MAX_HISTORICAL_RANGE_DAYS,
    OPEN_METEO_ARCHIVE_MIN_DATE,
    QueryType,
    WeatherRecordCreate,
    WeatherRecordUpdate,
)


def _utc_today() -> date:
    return datetime.now(timezone.utc).date()


def test_valid_current_forecast_and_historical_records() -> None:
    """Ensure valid payloads for all three query types pass validation."""
    today = _utc_today()

    current_payload = WeatherRecordCreate(
        location_name="  Tokyo  ",
        latitude=35.6762,
        longitude=139.6503,
        query_type=QueryType.CURRENT,
    )
    assert current_payload.location_name == "Tokyo"
    assert current_payload.start_date is None
    assert current_payload.end_date is None

    forecast_payload = WeatherRecordCreate(
        location_name="New York",
        latitude=40.7128,
        longitude=-74.0060,
        start_date=today,
        end_date=today + timedelta(days=4),
        query_type=QueryType.FORECAST,
    )
    assert forecast_payload.query_type == QueryType.FORECAST

    historical_payload = WeatherRecordCreate(
        location_name="Berlin",
        latitude=52.52,
        longitude=13.405,
        start_date=today - timedelta(days=10),
        end_date=today - timedelta(days=2),
        query_type=QueryType.HISTORICAL,
    )
    assert historical_payload.query_type == QueryType.HISTORICAL


def test_valid_partial_update_schema() -> None:
    """Ensure partial updates accept subsets of fields and strip text."""
    update_payload = WeatherRecordUpdate(
        location_name="  Paris  ",
        notes="  Updated travel note  ",
    )
    assert update_payload.location_name == "Paris"
    assert update_payload.notes == "Updated travel note"


@pytest.mark.parametrize("bad_name", ["", "   ", "\t\n"])
def test_rejects_empty_location_name(bad_name: str) -> None:
    """Empty or whitespace-only location names must raise a ValidationError."""
    with pytest.raises(ValidationError, match="Location name must not be empty"):
        WeatherRecordCreate(
            location_name=bad_name,
            latitude=10.0,
            longitude=20.0,
            query_type=QueryType.CURRENT,
        )

    with pytest.raises(ValidationError, match="Location name must not be empty"):
        WeatherRecordUpdate(location_name=bad_name)


@pytest.mark.parametrize(
    ("lat", "lon", "expected_msg"),
    [
        (-90.1, 0.0, "Latitude must be between -90 and 90 degrees"),
        (90.1, 0.0, "Latitude must be between -90 and 90 degrees"),
        (0.0, -180.1, "Longitude must be between -180 and 180 degrees"),
        (0.0, 180.1, "Longitude must be between -180 and 180 degrees"),
        (float("nan"), 0.0, "Latitude must be a finite number"),
        (0.0, float("inf"), "Longitude must be a finite number"),
    ],
)
def test_rejects_invalid_coordinates(lat: float, lon: float, expected_msg: str) -> None:
    """Coordinates outside bounds or non-finite values must be rejected."""
    with pytest.raises(ValidationError, match=expected_msg):
        WeatherRecordCreate(
            location_name="Test Place",
            latitude=lat,
            longitude=lon,
            query_type=QueryType.CURRENT,
        )


def test_rejects_invalid_query_type() -> None:
    """Unsupported query types must be rejected."""
    with pytest.raises(ValidationError):
        WeatherRecordCreate(
            location_name="Madrid",
            latitude=40.4168,
            longitude=-3.7038,
            query_type="hourly",  # type: ignore[arg-type]
        )


def test_rejects_reversed_and_incomplete_date_ranges() -> None:
    """start_date after end_date or half-specified ranges must be rejected."""
    today = _utc_today()

    with pytest.raises(ValidationError, match="start_date cannot be after end_date"):
        WeatherRecordCreate(
            location_name="Rome",
            latitude=41.9028,
            longitude=12.4964,
            start_date=today - timedelta(days=2),
            end_date=today - timedelta(days=5),
            query_type=QueryType.HISTORICAL,
        )

    with pytest.raises(ValidationError, match="Both start_date and end_date must be provided"):
        WeatherRecordCreate(
            location_name="Rome",
            latitude=41.9028,
            longitude=12.4964,
            start_date=today - timedelta(days=5),
            end_date=None,
            query_type=QueryType.HISTORICAL,
        )


def test_rejects_excessively_large_date_range() -> None:
    """Historical ranges larger than MAX_HISTORICAL_RANGE_DAYS must be rejected."""
    today = _utc_today()
    with pytest.raises(
        ValidationError,
        match=f"Historical date range cannot exceed {MAX_HISTORICAL_RANGE_DAYS} days",
    ):
        WeatherRecordCreate(
            location_name="Chicago",
            latitude=41.8781,
            longitude=-87.6298,
            start_date=today - timedelta(days=MAX_HISTORICAL_RANGE_DAYS + 5),
            end_date=today - timedelta(days=1),
            query_type=QueryType.HISTORICAL,
        )


def test_rejects_invalid_query_type_and_date_combinations() -> None:
    """Reject incompatible date combinations across current, historical, and forecast."""
    today = _utc_today()

    with pytest.raises(ValidationError, match="Date ranges are not supported for 'current'"):
        WeatherRecordCreate(
            location_name="Sydney",
            latitude=-33.8688,
            longitude=151.2093,
            start_date=today,
            end_date=today,
            query_type=QueryType.CURRENT,
        )

    with pytest.raises(ValidationError, match="Historical weather queries require both"):
        WeatherRecordCreate(
            location_name="Sydney",
            latitude=-33.8688,
            longitude=151.2093,
            query_type=QueryType.HISTORICAL,
        )

    with pytest.raises(ValidationError, match="Historical end_date cannot be in the future"):
        WeatherRecordCreate(
            location_name="Sydney",
            latitude=-33.8688,
            longitude=151.2093,
            start_date=today - timedelta(days=2),
            end_date=today + timedelta(days=2),
            query_type=QueryType.HISTORICAL,
        )

    with pytest.raises(ValidationError, match=OPEN_METEO_ARCHIVE_MIN_DATE.isoformat()):
        WeatherRecordCreate(
            location_name="Sydney",
            latitude=-33.8688,
            longitude=151.2093,
            start_date=date(1939, 12, 31),
            end_date=date(1940, 1, 5),
            query_type=QueryType.HISTORICAL,
        )

    with pytest.raises(ValidationError, match="Forecast start_date cannot be in the past"):
        WeatherRecordCreate(
            location_name="Toronto",
            latitude=43.6532,
            longitude=-79.3832,
            start_date=today - timedelta(days=1),
            end_date=today + timedelta(days=2),
            query_type=QueryType.FORECAST,
        )

    with pytest.raises(
        ValidationError,
        match=f"Forecast dates cannot extend more than {MAX_FORECAST_HORIZON_DAYS} days ahead",
    ):
        WeatherRecordCreate(
            location_name="Toronto",
            latitude=43.6532,
            longitude=-79.3832,
            start_date=today,
            end_date=today + timedelta(days=MAX_FORECAST_HORIZON_DAYS + 2),
            query_type=QueryType.FORECAST,
        )
