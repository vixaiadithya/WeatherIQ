"""CRUD business logic for persisted WeatherRecord entries backed by Open-Meteo."""

from datetime import datetime, timezone
from typing import Any, Literal

from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    DatabaseOperationError,
    LocationConsentError,
    RecordNotFoundError,
    ValidationDomainError,
)
from app.models.weather_record import WeatherRecord
from app.schemas.weather_record import (
    MAX_FORECAST_HORIZON_DAYS,
    QueryType,
    WeatherRecordPatch,
    WeatherRecordRequest,
    validate_date_range_for_query_type,
)
from app.services.open_meteo import OpenMeteoService

SortField = Literal["created_at", "updated_at", "location_name", "start_date"]
SortOrder = Literal["asc", "desc"]

_SORT_COLUMNS = {
    "created_at": WeatherRecord.created_at,
    "updated_at": WeatherRecord.updated_at,
    "location_name": WeatherRecord.location_name,
    "start_date": WeatherRecord.start_date,
}


def _format_resolved_name(name: str, admin1: str | None) -> str:
    if admin1 and admin1.lower() != name.lower():
        return f"{name}, {admin1}"
    return name


def _forecast_days_for_dates(start_date, end_date) -> int:
    if start_date is None or end_date is None:
        return MAX_FORECAST_HORIZON_DAYS
    today = datetime.now(timezone.utc).date()
    span = (end_date - today).days + 1
    return max(1, min(MAX_FORECAST_HORIZON_DAYS, span))


async def _resolve_location_and_fetch_weather(
    open_meteo: OpenMeteoService,
    *,
    location_name: str,
    latitude: float | None,
    longitude: float | None,
    resolved_name: str | None,
    country: str | None,
    query_type: QueryType,
    start_date,
    end_date,
    is_precise_location: bool,
    location_consent: bool,
) -> tuple[float, float, str | None, str | None, dict[str, Any]]:
    """Enforce location consent, resolve coordinates if omitted, and fetch live weather."""
    if is_precise_location and not location_consent:
        raise LocationConsentError()

    if latitude is not None and longitude is not None:
        final_lat = latitude
        final_lon = longitude
        final_resolved_name = resolved_name or location_name
        final_country = country
    else:
        geocode_response = await open_meteo.geocode_location(location_name)
        top_match = geocode_response.results[0]
        final_lat = top_match.latitude
        final_lon = top_match.longitude
        final_resolved_name = resolved_name or _format_resolved_name(
            top_match.name, top_match.admin1
        )
        final_country = country or top_match.country

    if query_type == QueryType.CURRENT:
        weather = await open_meteo.get_current_weather(final_lat, final_lon)
    elif query_type == QueryType.FORECAST:
        days = _forecast_days_for_dates(start_date, end_date)
        weather = await open_meteo.get_forecast(final_lat, final_lon, days=days)
    else:
        weather = await open_meteo.get_historical_weather(
            final_lat, final_lon, start_date, end_date
        )

    return (
        final_lat,
        final_lon,
        final_resolved_name,
        final_country,
        weather.model_dump(mode="json"),
    )


async def create_weather_record(
    db: Session,
    open_meteo: OpenMeteoService,
    payload: WeatherRecordRequest,
) -> WeatherRecord:
    """Resolve location, fetch live Open-Meteo weather, and persist a WeatherRecord."""
    lat, lon, resolved_name, country, snapshot = await _resolve_location_and_fetch_weather(
        open_meteo,
        location_name=payload.location_name,
        latitude=payload.latitude,
        longitude=payload.longitude,
        resolved_name=payload.resolved_name,
        country=payload.country,
        query_type=payload.query_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_precise_location=payload.is_precise_location,
        location_consent=payload.location_consent,
    )

    record = WeatherRecord(
        location_name=payload.location_name,
        resolved_name=resolved_name,
        country=country,
        latitude=lat,
        longitude=lon,
        start_date=payload.start_date,
        end_date=payload.end_date,
        query_type=payload.query_type.value,
        weather_snapshot_json=snapshot,
        notes=payload.notes,
    )

    try:
        db.add(record)
        db.commit()
        db.refresh(record)
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError(
            "Failed to save weather record to the database.", cause=exc
        ) from exc

    return record


def list_weather_records(
    db: Session,
    *,
    search: str | None = None,
    query_type: QueryType | None = None,
    sort_by: SortField = "created_at",
    sort_order: SortOrder = "desc",
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[WeatherRecord], int]:
    """Query saved weather records with search, filtering, sorting, and pagination."""
    stmt = select(WeatherRecord)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                WeatherRecord.location_name.ilike(pattern),
                WeatherRecord.resolved_name.ilike(pattern),
                WeatherRecord.country.ilike(pattern),
            )
        )

    if query_type is not None:
        stmt = stmt.where(WeatherRecord.query_type == query_type.value)

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    sort_col = _SORT_COLUMNS[sort_by]
    order_expr = asc(sort_col) if sort_order == "asc" else desc(sort_col)
    if sort_by == "start_date":
        # Preserve SQLite's archive ordering when the same query runs on PostgreSQL.
        order_expr = order_expr.nulls_first() if sort_order == "asc" else order_expr.nulls_last()
    stmt = stmt.order_by(order_expr, desc(WeatherRecord.id))
    stmt = stmt.offset((page - 1) * page_size).limit(page_size)

    items = list(db.scalars(stmt).all())
    return items, total


def get_weather_record_by_id(db: Session, record_id: int) -> WeatherRecord:
    """Retrieve a single WeatherRecord by ID or raise RecordNotFoundError."""
    record = db.scalar(select(WeatherRecord).where(WeatherRecord.id == record_id))
    if record is None:
        raise RecordNotFoundError(f"Weather record with id={record_id} was not found.")
    return record


async def update_weather_record(
    db: Session,
    open_meteo: OpenMeteoService,
    record_id: int,
    payload: WeatherRecordPatch,
) -> WeatherRecord:
    """Partially update a record, validate merged state, and refresh weather when location/dates change."""
    record = get_weather_record_by_id(db, record_id)
    fields_set = payload.model_fields_set

    if "location_name" in fields_set and payload.location_name is None:
        raise ValidationDomainError("location_name cannot be null.")
    if "query_type" in fields_set and payload.query_type is None:
        raise ValidationDomainError("query_type cannot be null.")

    merged_location_name = (
        payload.location_name
        if "location_name" in fields_set and payload.location_name is not None
        else record.location_name
    )
    merged_query_type = (
        payload.query_type
        if "query_type" in fields_set and payload.query_type is not None
        else QueryType(record.query_type)
    )
    merged_start_date = (
        payload.start_date if "start_date" in fields_set else record.start_date
    )
    merged_end_date = payload.end_date if "end_date" in fields_set else record.end_date
    merged_notes = payload.notes if "notes" in fields_set else record.notes

    try:
        validate_date_range_for_query_type(
            merged_query_type,
            merged_start_date,
            merged_end_date,
        )
    except ValueError as exc:
        raise ValidationDomainError(str(exc)) from exc

    coords_explicitly_sent = (
        "latitude" in fields_set
        and "longitude" in fields_set
        and payload.latitude is not None
        and payload.longitude is not None
    )
    coords_explicitly_nulled = (
        ("latitude" in fields_set and payload.latitude is None)
        or ("longitude" in fields_set and payload.longitude is None)
    )
    if coords_explicitly_nulled and merged_location_name == record.location_name:
        raise ValidationDomainError(
            "Coordinates cannot be cleared unless resolving a new location_name."
        )

    location_name_changed = (
        "location_name" in fields_set and merged_location_name != record.location_name
    )
    coords_changed = coords_explicitly_sent and (
        payload.latitude != record.latitude or payload.longitude != record.longitude
    )
    dates_or_type_changed = (
        merged_query_type.value != record.query_type
        or merged_start_date != record.start_date
        or merged_end_date != record.end_date
    )

    is_precise = bool(payload.is_precise_location)
    consent_given = bool(payload.location_consent)
    if is_precise and not consent_given:
        raise LocationConsentError()

    if location_name_changed or coords_changed or dates_or_type_changed:
        target_lat = payload.latitude if coords_explicitly_sent else (
            None if location_name_changed else record.latitude
        )
        target_lon = payload.longitude if coords_explicitly_sent else (
            None if location_name_changed else record.longitude
        )
        target_resolved = (
            payload.resolved_name
            if "resolved_name" in fields_set
            else (None if location_name_changed or coords_changed else record.resolved_name)
        )
        target_country = (
            payload.country
            if "country" in fields_set
            else (None if location_name_changed or coords_changed else record.country)
        )

        # Fetch fresh Open-Meteo data before mutating/committing the DB record
        (
            new_lat,
            new_lon,
            new_resolved,
            new_country,
            new_snapshot,
        ) = await _resolve_location_and_fetch_weather(
            open_meteo,
            location_name=merged_location_name,
            latitude=target_lat,
            longitude=target_lon,
            resolved_name=target_resolved,
            country=target_country,
            query_type=merged_query_type,
            start_date=merged_start_date,
            end_date=merged_end_date,
            is_precise_location=is_precise,
            location_consent=consent_given,
        )
    else:
        new_lat = record.latitude
        new_lon = record.longitude
        new_resolved = (
            payload.resolved_name if "resolved_name" in fields_set else record.resolved_name
        )
        new_country = payload.country if "country" in fields_set else record.country
        new_snapshot = record.weather_snapshot_json

    record.location_name = merged_location_name
    record.resolved_name = new_resolved
    record.country = new_country
    record.latitude = new_lat
    record.longitude = new_lon
    record.query_type = merged_query_type.value
    record.start_date = merged_start_date
    record.end_date = merged_end_date
    record.notes = merged_notes
    record.weather_snapshot_json = new_snapshot

    try:
        db.commit()
        db.refresh(record)
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError(
            "Failed to update weather record in the database.", cause=exc
        ) from exc

    return record


def delete_weather_record(db: Session, record_id: int) -> None:
    """Permanently delete a WeatherRecord by ID with transaction rollback on failure."""
    record = get_weather_record_by_id(db, record_id)
    try:
        db.delete(record)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError(
            "Failed to delete weather record from the database.", cause=exc
        ) from exc
