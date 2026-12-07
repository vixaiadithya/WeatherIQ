"""Pydantic v2 schemas and domain validation for WeatherRecord."""

import math
from datetime import date, datetime, timedelta, timezone
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

OPEN_METEO_ARCHIVE_MIN_DATE = date(1940, 1, 1)
MAX_HISTORICAL_RANGE_DAYS = 90
MAX_FORECAST_HORIZON_DAYS = 5


class QueryType(StrEnum):
    """Supported weather query modes."""

    CURRENT = "current"
    FORECAST = "forecast"
    HISTORICAL = "historical"


def _clean_optional_text(value: str | None, *, max_length: int, field_label: str) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > max_length:
        raise ValueError(f"{field_label} cannot exceed {max_length} characters.")
    return cleaned


def _validate_location_name(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Location name must not be empty.")
    if len(cleaned) > 255:
        raise ValueError("Location name cannot exceed 255 characters.")
    return cleaned


def _validate_coordinate(value: float, *, minimum: float, maximum: float, label: str) -> float:
    if not math.isfinite(value):
        raise ValueError(f"{label} must be a finite number.")
    if value < minimum or value > maximum:
        raise ValueError(f"{label} must be between {minimum:g} and {maximum:g} degrees.")
    return value


def validate_date_range_for_query_type(
    query_type: QueryType,
    start_date: date | None,
    end_date: date | None,
    *,
    today: date | None = None,
) -> None:
    """Validate date pairs, ordering, bounds, and query-type compatibility."""
    reference_today = today or datetime.now(timezone.utc).date()

    if (start_date is None) != (end_date is None):
        raise ValueError("Both start_date and end_date must be provided together.")

    if start_date is not None and end_date is not None and start_date > end_date:
        raise ValueError("start_date cannot be after end_date.")

    if query_type == QueryType.CURRENT:
        if start_date is not None or end_date is not None:
            raise ValueError(
                "Date ranges are not supported for 'current' weather queries; omit start_date and end_date."
            )
        return

    if query_type == QueryType.HISTORICAL:
        if start_date is None or end_date is None:
            raise ValueError("Historical weather queries require both start_date and end_date.")
        if start_date < OPEN_METEO_ARCHIVE_MIN_DATE:
            raise ValueError(
                f"Historical weather data is only available from {OPEN_METEO_ARCHIVE_MIN_DATE.isoformat()} onward."
            )
        if end_date > reference_today:
            raise ValueError("Historical end_date cannot be in the future.")
        if (end_date - start_date).days > MAX_HISTORICAL_RANGE_DAYS:
            raise ValueError(
                f"Historical date range cannot exceed {MAX_HISTORICAL_RANGE_DAYS} days."
            )
        return

    if query_type == QueryType.FORECAST and start_date is not None and end_date is not None:
        if start_date < reference_today:
            raise ValueError("Forecast start_date cannot be in the past.")
        max_forecast_date = reference_today + timedelta(days=MAX_FORECAST_HORIZON_DAYS)
        if end_date > max_forecast_date:
            raise ValueError(
                f"Forecast dates cannot extend more than {MAX_FORECAST_HORIZON_DAYS} days ahead."
            )
        if (end_date - start_date).days > MAX_FORECAST_HORIZON_DAYS:
            raise ValueError(
                f"Forecast date range cannot exceed {MAX_FORECAST_HORIZON_DAYS} days."
            )


class WeatherRecordBase(BaseModel):
    """Shared validated fields for weather records."""

    location_name: str = Field(..., description="User-entered location query.")
    resolved_name: str | None = Field(default=None, description="Geocoded location display name.")
    country: str | None = Field(default=None, description="Resolved country name or code.")
    latitude: float = Field(..., description="Latitude in decimal degrees [-90, 90].")
    longitude: float = Field(..., description="Longitude in decimal degrees [-180, 180].")
    start_date: date | None = Field(default=None, description="Start date for range queries.")
    end_date: date | None = Field(default=None, description="End date for range queries.")
    query_type: QueryType = Field(..., description="Query mode: current, forecast, or historical.")
    weather_snapshot_json: dict[str, Any] | None = Field(
        default=None, description="Serialized weather payload returned by Open-Meteo."
    )
    notes: str | None = Field(default=None, description="Optional user notes.")

    @field_validator("location_name")
    @classmethod
    def check_location_name(cls, value: str) -> str:
        return _validate_location_name(value)

    @field_validator("resolved_name")
    @classmethod
    def check_resolved_name(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=255, field_label="Resolved name")

    @field_validator("country")
    @classmethod
    def check_country(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=120, field_label="Country")

    @field_validator("notes")
    @classmethod
    def check_notes(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=2000, field_label="Notes")

    @field_validator("latitude")
    @classmethod
    def check_latitude(cls, value: float) -> float:
        return _validate_coordinate(value, minimum=-90.0, maximum=90.0, label="Latitude")

    @field_validator("longitude")
    @classmethod
    def check_longitude(cls, value: float) -> float:
        return _validate_coordinate(value, minimum=-180.0, maximum=180.0, label="Longitude")


class WeatherRecordCreate(WeatherRecordBase):
    """Schema for creating a new persisted weather record."""

    @model_validator(mode="after")
    def validate_dates_and_mode(self) -> "WeatherRecordCreate":
        validate_date_range_for_query_type(
            self.query_type,
            self.start_date,
            self.end_date,
        )
        return self


class WeatherRecordUpdate(BaseModel):
    """Schema for partially updating an existing weather record."""

    location_name: str | None = None
    resolved_name: str | None = None
    country: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    start_date: date | None = None
    end_date: date | None = None
    query_type: QueryType | None = None
    weather_snapshot_json: dict[str, Any] | None = None
    notes: str | None = None

    @field_validator("location_name")
    @classmethod
    def check_location_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_location_name(value)

    @field_validator("resolved_name")
    @classmethod
    def check_resolved_name(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=255, field_label="Resolved name")

    @field_validator("country")
    @classmethod
    def check_country(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=120, field_label="Country")

    @field_validator("notes")
    @classmethod
    def check_notes(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=2000, field_label="Notes")

    @field_validator("latitude")
    @classmethod
    def check_latitude(cls, value: float | None) -> float | None:
        if value is None:
            return None
        return _validate_coordinate(value, minimum=-90.0, maximum=90.0, label="Latitude")

    @field_validator("longitude")
    @classmethod
    def check_longitude(cls, value: float | None) -> float | None:
        if value is None:
            return None
        return _validate_coordinate(value, minimum=-180.0, maximum=180.0, label="Longitude")

    @model_validator(mode="after")
    def validate_partial_dates(self) -> "WeatherRecordUpdate":
        if self.start_date is not None and self.end_date is not None:
            if self.start_date > self.end_date:
                raise ValueError("start_date cannot be after end_date.")
            if (self.end_date - self.start_date).days > MAX_HISTORICAL_RANGE_DAYS:
                raise ValueError(
                    f"Date range cannot exceed {MAX_HISTORICAL_RANGE_DAYS} days."
                )

        if self.query_type is not None:
            if (self.start_date is not None) != (self.end_date is not None):
                raise ValueError("Both start_date and end_date must be provided together.")
            if self.query_type == QueryType.CURRENT and (
                self.start_date is not None or self.end_date is not None
            ):
                raise ValueError(
                    "Date ranges are not supported for 'current' weather queries; omit start_date and end_date."
                )
            if self.start_date is not None and self.end_date is not None:
                validate_date_range_for_query_type(
                    self.query_type,
                    self.start_date,
                    self.end_date,
                )
        return self


class WeatherRecordResponse(WeatherRecordBase):
    """Schema returned when reading a persisted weather record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime


class WeatherRecordRequest(BaseModel):
    """API payload for POST /api/v1/records; resolves location and fetches live weather."""

    location_name: str = Field(
        ...,
        description="City name, postal code, label, or 'lat, lon' coordinates.",
        examples=["Chennai"],
    )
    latitude: float | None = Field(
        default=None,
        description="Optional explicit latitude [-90, 90] (must pair with longitude).",
    )
    longitude: float | None = Field(
        default=None,
        description="Optional explicit longitude [-180, 180] (must pair with latitude).",
    )
    resolved_name: str | None = Field(default=None, description="Optional resolved display name.")
    country: str | None = Field(default=None, description="Optional country name.")
    query_type: QueryType = Field(
        default=QueryType.CURRENT,
        description="Query mode: current, forecast, or historical.",
    )
    start_date: date | None = Field(default=None, description="Start date for range queries.")
    end_date: date | None = Field(default=None, description="End date for range queries.")
    notes: str | None = Field(default=None, description="Optional user notes.")
    is_precise_location: bool = Field(
        default=False,
        description="True when coordinates originate from precise device geolocation.",
    )
    location_consent: bool = Field(
        default=False,
        description="Explicit user consent required when is_precise_location is true.",
    )

    @field_validator("location_name")
    @classmethod
    def check_location_name(cls, value: str) -> str:
        return _validate_location_name(value)

    @field_validator("resolved_name")
    @classmethod
    def check_resolved_name(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=255, field_label="Resolved name")

    @field_validator("country")
    @classmethod
    def check_country(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=120, field_label="Country")

    @field_validator("notes")
    @classmethod
    def check_notes(cls, value: str | None) -> str | None:
        return _clean_optional_text(value, max_length=2000, field_label="Notes")

    @field_validator("latitude")
    @classmethod
    def check_latitude(cls, value: float | None) -> float | None:
        if value is None:
            return None
        return _validate_coordinate(value, minimum=-90.0, maximum=90.0, label="Latitude")

    @field_validator("longitude")
    @classmethod
    def check_longitude(cls, value: float | None) -> float | None:
        if value is None:
            return None
        return _validate_coordinate(value, minimum=-180.0, maximum=180.0, label="Longitude")

    @model_validator(mode="after")
    def validate_request(self) -> "WeatherRecordRequest":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Both latitude and longitude must be provided together.")
        validate_date_range_for_query_type(
            self.query_type,
            self.start_date,
            self.end_date,
        )
        return self


class WeatherRecordPatch(WeatherRecordUpdate):
    """API payload for PATCH /api/v1/records/{id} supporting consent tracking."""

    is_precise_location: bool | None = None
    location_consent: bool | None = None

    @model_validator(mode="after")
    def validate_coordinate_pair(self) -> "WeatherRecordPatch":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Both latitude and longitude must be provided together.")
        return self


class WeatherRecordListResponse(BaseModel):
    """Paginated list response for saved weather records."""

    items: list[WeatherRecordResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DeleteRecordResponse(BaseModel):
    """Confirmation payload returned after deleting a weather record."""

    deleted: bool = True
    id: int
    message: str
