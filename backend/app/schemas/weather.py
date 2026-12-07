"""Pydantic v2 response schemas for Open-Meteo geocoding and weather endpoints."""

from datetime import date
from typing import Literal

from pydantic import BaseModel


class GeocodedLocation(BaseModel):
    """Normalized location match from Open-Meteo geocoding or direct coordinates."""

    id: int | None = None
    name: str
    country: str | None = None
    country_code: str | None = None
    admin1: str | None = None
    admin2: str | None = None
    latitude: float
    longitude: float
    timezone: str | None = None
    population: int | None = None
    source: Literal["open-meteo-geocoding", "direct-coordinates"] = "open-meteo-geocoding"


class GeocodeResponse(BaseModel):
    """Geocoding search result wrapper indicating ambiguity when multiple matches exist."""

    query: str
    count: int
    ambiguous: bool
    results: list[GeocodedLocation]


class CurrentWeatherResponse(BaseModel):
    """Real-time weather observation payload for a coordinate pair."""

    latitude: float
    longitude: float
    timezone: str
    timezone_abbreviation: str | None = None
    elevation: float | None = None
    observed_at: str
    temperature_c: float | None = None
    feels_like_c: float | None = None
    humidity_percent: float | None = None
    wind_speed_kmh: float | None = None
    wind_direction_deg: float | None = None
    precipitation_mm: float | None = None
    pressure_hpa: float | None = None
    weather_code: int | None = None
    condition: str
    is_day: bool | None = None
    data_source: str = "Open-Meteo Forecast API (Current)"


class DailyForecastItem(BaseModel):
    """Single day entry in a multi-day weather forecast."""

    date: date
    weather_code: int | None = None
    condition: str
    temp_max_c: float | None = None
    temp_min_c: float | None = None
    precipitation_probability_max: float | None = None
    precipitation_sum_mm: float | None = None
    sunrise: str | None = None
    sunset: str | None = None
    uv_index_max: float | None = None


class HourlyForecastItem(BaseModel):
    """Single hourly entry in a multi-day weather forecast."""

    time: str
    temperature_c: float | None = None
    precipitation_mm: float | None = None
    precipitation_probability: float | None = None
    weather_code: int | None = None
    condition: str


class ForecastResponse(BaseModel):
    """Five-day (or N-day) daily + hourly forecast payload."""

    latitude: float
    longitude: float
    timezone: str
    timezone_abbreviation: str | None = None
    days_requested: int
    daily: list[DailyForecastItem]
    hourly: list[HourlyForecastItem]
    data_source: str = "Open-Meteo Forecast API"


class HistoricalDailyItem(BaseModel):
    """Single daily historical observation/reanalysis record."""

    date: date
    weather_code: int | None = None
    condition: str
    temp_max_c: float | None = None
    temp_min_c: float | None = None
    temp_mean_c: float | None = None
    precipitation_sum_mm: float | None = None


class HistoricalWeatherResponse(BaseModel):
    """Historical weather payload clearly tagged as historical reanalysis data."""

    latitude: float
    longitude: float
    timezone: str
    timezone_abbreviation: str | None = None
    start_date: date
    end_date: date
    data_kind: Literal["historical_reanalysis"] = "historical_reanalysis"
    archive_note: str
    daily: list[HistoricalDailyItem]
    data_source: str = "Open-Meteo Historical Weather Archive (ERA5 Reanalysis)"
