"""REST endpoints for Open-Meteo geocoding, current, forecast, and historical weather."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.schemas.weather import (
    CurrentWeatherResponse,
    ForecastResponse,
    GeocodeResponse,
    HistoricalWeatherResponse,
)
from app.services.open_meteo import OpenMeteoService

router = APIRouter(prefix="/weather")


def get_weather_service() -> OpenMeteoService:
    """Provide an OpenMeteoService instance for request handling."""
    return OpenMeteoService()


WeatherServiceDep = Annotated[OpenMeteoService, Depends(get_weather_service)]


@router.get(
    "/geocode",
    response_model=GeocodeResponse,
    summary="Geocode a city, postal code, or coordinate pair",
)
async def geocode_location(
    service: WeatherServiceDep,
    q: str = Query(
        ...,
        min_length=1,
        description="City name, supported postal code, or direct 'lat, lon' coordinates.",
        examples=["Chennai"],
    ),
) -> GeocodeResponse:
    """Resolve a search query into matching geographic locations."""
    return await service.geocode_location(q)


@router.get(
    "/current",
    response_model=CurrentWeatherResponse,
    summary="Fetch real-time weather conditions",
)
async def get_current_weather(
    service: WeatherServiceDep,
    lat: float = Query(..., description="Latitude in decimal degrees [-90, 90].", examples=[13.08]),
    lon: float = Query(..., description="Longitude in decimal degrees [-180, 180].", examples=[80.27]),
) -> CurrentWeatherResponse:
    """Retrieve current temperature, feels-like, humidity, wind, precipitation, pressure, and WMO condition."""
    return await service.get_current_weather(lat, lon)


@router.get(
    "/forecast",
    response_model=ForecastResponse,
    summary="Fetch multi-day daily and hourly forecast",
)
async def get_forecast(
    service: WeatherServiceDep,
    lat: float = Query(..., description="Latitude in decimal degrees [-90, 90].", examples=[13.08]),
    lon: float = Query(..., description="Longitude in decimal degrees [-180, 180].", examples=[80.27]),
    days: int = Query(5, ge=1, le=5, description="Number of forecast days (1 to 5)."),
) -> ForecastResponse:
    """Retrieve daily and hourly forecast data in the location's local time zone."""
    return await service.get_forecast(lat, lon, days=days)


@router.get(
    "/historical",
    response_model=HistoricalWeatherResponse,
    summary="Fetch historical ERA5 reanalysis weather for a date range",
)
async def get_historical_weather(
    service: WeatherServiceDep,
    lat: float = Query(..., description="Latitude in decimal degrees [-90, 90].", examples=[13.08]),
    lon: float = Query(..., description="Longitude in decimal degrees [-180, 180].", examples=[80.27]),
    start_date: date = Query(..., description="Start date (YYYY-MM-DD, >= 1940-01-01)."),
    end_date: date = Query(..., description="End date (YYYY-MM-DD, <= today UTC)."),
) -> HistoricalWeatherResponse:
    """Retrieve historical temperature and precipitation reanalysis data (distinct from forecasts)."""
    return await service.get_historical_weather(lat, lon, start_date, end_date)
