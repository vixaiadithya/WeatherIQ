"""Pydantic schemas package."""

from app.schemas.health import HealthResponse
from app.schemas.weather import (
    CurrentWeatherResponse,
    DailyForecastItem,
    ForecastResponse,
    GeocodedLocation,
    GeocodeResponse,
    HistoricalDailyItem,
    HistoricalWeatherResponse,
    HourlyForecastItem,
)
from app.schemas.weather_record import (
    DeleteRecordResponse,
    MAX_FORECAST_HORIZON_DAYS,
    MAX_HISTORICAL_RANGE_DAYS,
    OPEN_METEO_ARCHIVE_MIN_DATE,
    QueryType,
    WeatherRecordCreate,
    WeatherRecordListResponse,
    WeatherRecordPatch,
    WeatherRecordRequest,
    WeatherRecordResponse,
    WeatherRecordUpdate,
    validate_date_range_for_query_type,
)

__all__ = [
    "CurrentWeatherResponse",
    "DailyForecastItem",
    "DeleteRecordResponse",
    "ForecastResponse",
    "GeocodedLocation",
    "GeocodeResponse",
    "HealthResponse",
    "HistoricalDailyItem",
    "HistoricalWeatherResponse",
    "HourlyForecastItem",
    "MAX_FORECAST_HORIZON_DAYS",
    "MAX_HISTORICAL_RANGE_DAYS",
    "OPEN_METEO_ARCHIVE_MIN_DATE",
    "QueryType",
    "WeatherRecordCreate",
    "WeatherRecordListResponse",
    "WeatherRecordPatch",
    "WeatherRecordRequest",
    "WeatherRecordResponse",
    "WeatherRecordUpdate",
    "validate_date_range_for_query_type",
]
