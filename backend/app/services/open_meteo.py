"""Asynchronous Open-Meteo API client service."""

import asyncio
import re
from datetime import date
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.exceptions import (
    DataUnavailableError,
    LocationNotFoundError,
    RateLimitError,
    UpstreamServiceError,
    UpstreamTimeoutError,
    ValidationDomainError,
)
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
    MAX_FORECAST_HORIZON_DAYS,
    QueryType,
    _validate_coordinate,
    validate_date_range_for_query_type,
)
from app.services.weather_codes import describe_weather_code

_COORDINATE_PAIR_RE = re.compile(
    r"^\s*([-+]?\d+(?:\.\d+)?)\s*,\s*([-+]?\d+(?:\.\d+)?)\s*$"
)
_TRANSIENT_HTTP_STATUSES = {502, 503, 504}


def _safe_item(values: Any, index: int) -> Any:
    """Safely index a list field from an Open-Meteo response payload."""
    if isinstance(values, list) and 0 <= index < len(values):
        return values[index]
    return None


def _validate_lat_lon(lat: float, lon: float) -> tuple[float, float]:
    """Validate latitude and longitude using Phase 1 coordinate rules."""
    try:
        validated_lat = _validate_coordinate(lat, minimum=-90.0, maximum=90.0, label="Latitude")
        validated_lon = _validate_coordinate(lon, minimum=-180.0, maximum=180.0, label="Longitude")
    except ValueError as exc:
        raise ValidationDomainError(str(exc)) from exc
    return validated_lat, validated_lon


class OpenMeteoService:
    """Async client wrapping Open-Meteo Geocoding, Forecast, and Historical Archive APIs."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self._external_client = client

    async def _request_json(self, url: str, params: dict[str, Any]) -> dict[str, Any]:
        """Perform an async GET request with bounded retries and structured error mapping."""
        max_retries = max(0, self.settings.HTTP_MAX_RETRIES)
        backoff = max(0.0, self.settings.HTTP_RETRY_BACKOFF_SECONDS)

        if self._external_client is not None:
            return await self._execute_with_retries(
                self._external_client, url, params, max_retries, backoff
            )

        timeout = httpx.Timeout(self.settings.HTTP_TIMEOUT_SECONDS)
        async with httpx.AsyncClient(timeout=timeout) as owned_client:
            return await self._execute_with_retries(
                owned_client, url, params, max_retries, backoff
            )

    async def _execute_with_retries(
        self,
        client: httpx.AsyncClient,
        url: str,
        params: dict[str, Any],
        max_retries: int,
        backoff: float,
    ) -> dict[str, Any]:
        for attempt in range(max_retries + 1):
            try:
                response = await client.get(url, params=params)
            except httpx.TimeoutException as exc:
                if attempt < max_retries:
                    await asyncio.sleep(backoff * (attempt + 1))
                    continue
                raise UpstreamTimeoutError(
                    "Open-Meteo request timed out. Please try again shortly."
                ) from exc
            except httpx.TransportError as exc:
                if attempt < max_retries:
                    await asyncio.sleep(backoff * (attempt + 1))
                    continue
                raise UpstreamServiceError(
                    "Unable to reach Open-Meteo weather service.",
                    status_code=503,
                ) from exc

            if response.status_code == 429:
                raise RateLimitError(
                    "Open-Meteo API rate limit reached. Please wait before retrying."
                )

            if response.status_code in _TRANSIENT_HTTP_STATUSES:
                if attempt < max_retries:
                    await asyncio.sleep(backoff * (attempt + 1))
                    continue
                raise UpstreamServiceError(
                    f"Open-Meteo returned transient HTTP {response.status_code}.",
                    status_code=503,
                )

            try:
                payload = response.json()
            except ValueError as exc:
                raise UpstreamServiceError(
                    "Received an invalid non-JSON response from Open-Meteo."
                ) from exc

            if not isinstance(payload, dict):
                raise UpstreamServiceError(
                    "Received an unexpected payload format from Open-Meteo."
                )

            if payload.get("error") is True:
                reason = str(payload.get("reason") or "Open-Meteo rejected the request.")
                if 400 <= response.status_code < 500:
                    raise ValidationDomainError(reason)
                raise UpstreamServiceError(reason)

            if response.status_code >= 400:
                raise UpstreamServiceError(
                    f"Open-Meteo request failed with HTTP {response.status_code}."
                )

            return payload

        raise UpstreamServiceError("Open-Meteo request failed after retries.")

    async def geocode_location(self, query: str) -> GeocodeResponse:
        """Resolve a city name, supported postal code, or direct 'lat, lon' coordinate pair."""
        cleaned = query.strip()
        if not cleaned:
            raise ValidationDomainError("Location search query 'q' must not be empty.")

        coord_match = _COORDINATE_PAIR_RE.match(cleaned)
        if coord_match:
            lat, lon = _validate_lat_lon(
                float(coord_match.group(1)),
                float(coord_match.group(2)),
            )
            direct_location = GeocodedLocation(
                id=None,
                name=f"{lat:.4f}, {lon:.4f}",
                latitude=lat,
                longitude=lon,
                source="direct-coordinates",
            )
            return GeocodeResponse(
                query=cleaned,
                count=1,
                ambiguous=False,
                results=[direct_location],
            )

        payload = await self._request_json(
            self.settings.OPEN_METEO_GEOCODING_URL,
            {
                "name": cleaned,
                "count": 10,
                "language": "en",
                "format": "json",
            },
        )

        raw_results = payload.get("results")
        if not isinstance(raw_results, list) or len(raw_results) == 0:
            raise LocationNotFoundError(f"No matching locations found for '{cleaned}'.")

        locations: list[GeocodedLocation] = []
        for item in raw_results:
            if not isinstance(item, dict):
                continue
            lat_val = item.get("latitude")
            lon_val = item.get("longitude")
            name_val = item.get("name")
            if lat_val is None or lon_val is None or not name_val:
                continue
            locations.append(
                GeocodedLocation(
                    id=item.get("id"),
                    name=str(name_val),
                    country=item.get("country"),
                    country_code=item.get("country_code"),
                    admin1=item.get("admin1"),
                    admin2=item.get("admin2"),
                    latitude=float(lat_val),
                    longitude=float(lon_val),
                    timezone=item.get("timezone"),
                    population=item.get("population"),
                    source="open-meteo-geocoding",
                )
            )

        if not locations:
            raise LocationNotFoundError(f"No matching locations found for '{cleaned}'.")

        return GeocodeResponse(
            query=cleaned,
            count=len(locations),
            ambiguous=len(locations) > 1,
            results=locations,
        )

    async def get_current_weather(self, lat: float, lon: float) -> CurrentWeatherResponse:
        """Fetch real-time weather conditions for validated coordinates."""
        valid_lat, valid_lon = _validate_lat_lon(lat, lon)

        payload = await self._request_json(
            self.settings.OPEN_METEO_FORECAST_URL,
            {
                "latitude": valid_lat,
                "longitude": valid_lon,
                "timezone": "auto",
                "current": ",".join(
                    [
                        "temperature_2m",
                        "relative_humidity_2m",
                        "apparent_temperature",
                        "is_day",
                        "precipitation",
                        "weather_code",
                        "pressure_msl",
                        "surface_pressure",
                        "wind_speed_10m",
                        "wind_direction_10m",
                    ]
                ),
            },
        )

        current = payload.get("current")
        if not isinstance(current, dict) or not current.get("time"):
            raise DataUnavailableError(
                "Current weather data is unavailable for the requested coordinates."
            )

        raw_code = current.get("weather_code")
        weather_code = int(raw_code) if raw_code is not None else None
        raw_is_day = current.get("is_day")
        is_day = bool(raw_is_day) if raw_is_day is not None else None
        pressure = current.get("pressure_msl")
        if pressure is None:
            pressure = current.get("surface_pressure")

        return CurrentWeatherResponse(
            latitude=float(payload.get("latitude", valid_lat)),
            longitude=float(payload.get("longitude", valid_lon)),
            timezone=str(payload.get("timezone") or "UTC"),
            timezone_abbreviation=payload.get("timezone_abbreviation"),
            elevation=payload.get("elevation"),
            observed_at=str(current["time"]),
            temperature_c=current.get("temperature_2m"),
            feels_like_c=current.get("apparent_temperature"),
            humidity_percent=current.get("relative_humidity_2m"),
            wind_speed_kmh=current.get("wind_speed_10m"),
            wind_direction_deg=current.get("wind_direction_10m"),
            precipitation_mm=current.get("precipitation"),
            pressure_hpa=pressure,
            weather_code=weather_code,
            condition=describe_weather_code(weather_code),
            is_day=is_day,
        )

    async def get_forecast(
        self, lat: float, lon: float, days: int = 5
    ) -> ForecastResponse:
        """Fetch daily and hourly forecast data for 1 to 5 days in the location's timezone."""
        valid_lat, valid_lon = _validate_lat_lon(lat, lon)
        if days < 1 or days > MAX_FORECAST_HORIZON_DAYS:
            raise ValidationDomainError(
                f"Forecast days must be between 1 and {MAX_FORECAST_HORIZON_DAYS}."
            )

        payload = await self._request_json(
            self.settings.OPEN_METEO_FORECAST_URL,
            {
                "latitude": valid_lat,
                "longitude": valid_lon,
                "timezone": "auto",
                "forecast_days": days,
                "daily": ",".join(
                    [
                        "weather_code",
                        "temperature_2m_max",
                        "temperature_2m_min",
                        "sunrise",
                        "sunset",
                        "uv_index_max",
                        "precipitation_sum",
                        "precipitation_probability_max",
                    ]
                ),
                "hourly": ",".join(
                    [
                        "temperature_2m",
                        "precipitation",
                        "precipitation_probability",
                        "weather_code",
                    ]
                ),
            },
        )

        daily_block = payload.get("daily")
        hourly_block = payload.get("hourly")
        if not isinstance(daily_block, dict) or not isinstance(daily_block.get("time"), list):
            raise DataUnavailableError(
                "Forecast data is unavailable for the requested coordinates."
            )

        daily_dates = daily_block["time"]
        daily_items: list[DailyForecastItem] = []
        for idx, raw_date in enumerate(daily_dates):
            raw_code = _safe_item(daily_block.get("weather_code"), idx)
            code = int(raw_code) if raw_code is not None else None
            daily_items.append(
                DailyForecastItem(
                    date=date.fromisoformat(str(raw_date)),
                    weather_code=code,
                    condition=describe_weather_code(code),
                    temp_max_c=_safe_item(daily_block.get("temperature_2m_max"), idx),
                    temp_min_c=_safe_item(daily_block.get("temperature_2m_min"), idx),
                    precipitation_probability_max=_safe_item(
                        daily_block.get("precipitation_probability_max"), idx
                    ),
                    precipitation_sum_mm=_safe_item(daily_block.get("precipitation_sum"), idx),
                    sunrise=_safe_item(daily_block.get("sunrise"), idx),
                    sunset=_safe_item(daily_block.get("sunset"), idx),
                    uv_index_max=_safe_item(daily_block.get("uv_index_max"), idx),
                )
            )

        hourly_items: list[HourlyForecastItem] = []
        if isinstance(hourly_block, dict) and isinstance(hourly_block.get("time"), list):
            for idx, raw_time in enumerate(hourly_block["time"]):
                raw_code = _safe_item(hourly_block.get("weather_code"), idx)
                code = int(raw_code) if raw_code is not None else None
                hourly_items.append(
                    HourlyForecastItem(
                        time=str(raw_time),
                        temperature_c=_safe_item(hourly_block.get("temperature_2m"), idx),
                        precipitation_mm=_safe_item(hourly_block.get("precipitation"), idx),
                        precipitation_probability=_safe_item(
                            hourly_block.get("precipitation_probability"), idx
                        ),
                        weather_code=code,
                        condition=describe_weather_code(code),
                    )
                )

        return ForecastResponse(
            latitude=float(payload.get("latitude", valid_lat)),
            longitude=float(payload.get("longitude", valid_lon)),
            timezone=str(payload.get("timezone") or "UTC"),
            timezone_abbreviation=payload.get("timezone_abbreviation"),
            days_requested=days,
            daily=daily_items,
            hourly=hourly_items,
        )

    async def get_historical_weather(
        self,
        lat: float,
        lon: float,
        start_date: date,
        end_date: date,
    ) -> HistoricalWeatherResponse:
        """Fetch historical ERA5 reanalysis temperature and precipitation for a date range."""
        valid_lat, valid_lon = _validate_lat_lon(lat, lon)
        try:
            validate_date_range_for_query_type(QueryType.HISTORICAL, start_date, end_date)
        except ValueError as exc:
            raise ValidationDomainError(str(exc)) from exc

        payload = await self._request_json(
            self.settings.OPEN_METEO_ARCHIVE_URL,
            {
                "latitude": valid_lat,
                "longitude": valid_lon,
                "start_date": start_date.isoformat(),
                "end_date": end_date.isoformat(),
                "timezone": "auto",
                "daily": ",".join(
                    [
                        "weather_code",
                        "temperature_2m_max",
                        "temperature_2m_min",
                        "temperature_2m_mean",
                        "precipitation_sum",
                    ]
                ),
            },
        )

        daily_block = payload.get("daily")
        if not isinstance(daily_block, dict) or not isinstance(daily_block.get("time"), list):
            raise DataUnavailableError(
                "Historical reanalysis data is unavailable for the requested location or date range.",
                code="historical_data_unavailable",
            )

        daily_items: list[HistoricalDailyItem] = []
        missing_rows = 0
        for idx, raw_date in enumerate(daily_block["time"]):
            raw_code = _safe_item(daily_block.get("weather_code"), idx)
            code = int(raw_code) if raw_code is not None else None
            t_max = _safe_item(daily_block.get("temperature_2m_max"), idx)
            t_min = _safe_item(daily_block.get("temperature_2m_min"), idx)
            t_mean = _safe_item(daily_block.get("temperature_2m_mean"), idx)
            precip = _safe_item(daily_block.get("precipitation_sum"), idx)
            if t_max is None and t_min is None and t_mean is None and precip is None:
                missing_rows += 1
            daily_items.append(
                HistoricalDailyItem(
                    date=date.fromisoformat(str(raw_date)),
                    weather_code=code,
                    condition=describe_weather_code(code),
                    temp_max_c=t_max,
                    temp_min_c=t_min,
                    temp_mean_c=t_mean,
                    precipitation_sum_mm=precip,
                )
            )

        if not daily_items or missing_rows == len(daily_items):
            raise DataUnavailableError(
                "Historical reanalysis data is not yet available for the requested dates "
                "(Open-Meteo ERA5 archive typically lags 2–5 days behind the current date).",
                code="historical_data_unavailable",
            )

        if missing_rows > 0:
            archive_note = (
                "Historical ERA5 reanalysis data (distinct from forecasts). "
                f"Note: {missing_rows} day(s) in this window do not yet have published values "
                "due to Open-Meteo's typical 2–5 day archive delay."
            )
        else:
            archive_note = (
                "Historical ERA5 reanalysis data (distinct from forecasts). "
                "All requested dates are available."
            )

        return HistoricalWeatherResponse(
            latitude=float(payload.get("latitude", valid_lat)),
            longitude=float(payload.get("longitude", valid_lon)),
            timezone=str(payload.get("timezone") or "UTC"),
            timezone_abbreviation=payload.get("timezone_abbreviation"),
            start_date=start_date,
            end_date=end_date,
            archive_note=archive_note,
            daily=daily_items,
        )
