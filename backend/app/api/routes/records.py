"""CRUD and CSV/JSON export REST endpoints for persisted WeatherRecord entries."""

import json
import math
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Response, status
from sqlalchemy.orm import Session

from app.api.routes.weather import WeatherServiceDep
from app.db.session import get_db
from app.schemas.weather_record import (
    DeleteRecordResponse,
    QueryType,
    WeatherRecordListResponse,
    WeatherRecordPatch,
    WeatherRecordRequest,
    WeatherRecordResponse,
)
from app.services.export_service import (
    build_csv_export,
    build_json_export,
    load_records_for_export,
    parse_record_ids,
)
from app.services.record_service import (
    SortField,
    SortOrder,
    create_weather_record,
    delete_weather_record,
    get_weather_record_by_id,
    list_weather_records,
    update_weather_record,
)

router = APIRouter(prefix="/records")

DbSessionDep = Annotated[Session, Depends(get_db)]


@router.post(
    "",
    response_model=WeatherRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a weather record with live Open-Meteo data",
)
async def create_record(
    payload: WeatherRecordRequest,
    db: DbSessionDep,
    weather_service: WeatherServiceDep,
) -> WeatherRecordResponse:
    """Validate location/dates, enforce consent for device GPS, fetch Open-Meteo weather, and save."""
    record = await create_weather_record(db, weather_service, payload)
    return WeatherRecordResponse.model_validate(record)


# Static /export route MUST remain registered before dynamic /{record_id} routes.
@router.get(
    "/export",
    summary="Export saved weather records as downloadable CSV or JSON",
)
def export_records(
    db: DbSessionDep,
    format: Literal["csv", "json"] = Query(
        "json",
        description="Export format: 'csv' or 'json'.",
    ),
    ids: str | None = Query(
        None,
        description="Optional comma-separated record IDs to export (e.g. '1,2').",
    ),
) -> Response:
    """Export all or selected weather records with units, timestamps, and CSV injection protection."""
    parsed_ids = parse_record_ids(ids)
    records = load_records_for_export(db, parsed_ids)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    if format == "csv":
        csv_body = build_csv_export(records)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="weatheriq_records_{stamp}.csv"'
            },
        )

    json_payload = build_json_export(records)
    return Response(
        content=json.dumps(json_payload, indent=2),
        media_type="application/json; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="weatheriq_records_{stamp}.json"'
        },
    )


@router.get(
    "",
    response_model=WeatherRecordListResponse,
    summary="List saved weather records with search, filtering, sorting, and pagination",
)
def list_records(
    db: DbSessionDep,
    page: int = Query(1, ge=1, description="1-based page number."),
    page_size: int = Query(20, ge=1, le=100, description="Records per page (1-100)."),
    search: str | None = Query(
        None,
        description="Case-insensitive substring match against location, resolved name, or country.",
    ),
    query_type: QueryType | None = Query(
        None,
        description="Optional filter by query_type (current, forecast, historical).",
    ),
    sort_by: SortField = Query(
        "created_at",
        description="Column to sort by: created_at, updated_at, location_name, or start_date.",
    ),
    sort_order: SortOrder = Query(
        "desc",
        description="Sort direction: asc or desc.",
    ),
) -> WeatherRecordListResponse:
    """Retrieve paginated saved weather records."""
    items, total = list_weather_records(
        db,
        search=search,
        query_type=query_type,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    return WeatherRecordListResponse(
        items=[WeatherRecordResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/{record_id}",
    response_model=WeatherRecordResponse,
    summary="Retrieve a single saved weather record by ID",
)
def get_record(
    db: DbSessionDep,
    record_id: int = Path(..., ge=1, description="ID of the weather record."),
) -> WeatherRecordResponse:
    """Return a single persisted weather record or 404 if not found."""
    record = get_weather_record_by_id(db, record_id)
    return WeatherRecordResponse.model_validate(record)


@router.patch(
    "/{record_id}",
    response_model=WeatherRecordResponse,
    summary="Update a saved weather record and refresh weather if location/dates change",
)
async def patch_record(
    payload: WeatherRecordPatch,
    db: DbSessionDep,
    weather_service: WeatherServiceDep,
    record_id: int = Path(..., ge=1, description="ID of the weather record."),
) -> WeatherRecordResponse:
    """Update location, date range, or notes; preserves existing record if upstream API fails."""
    record = await update_weather_record(db, weather_service, record_id, payload)
    return WeatherRecordResponse.model_validate(record)


@router.delete(
    "/{record_id}",
    response_model=DeleteRecordResponse,
    summary="Delete a saved weather record permanently",
)
def remove_record(
    db: DbSessionDep,
    record_id: int = Path(..., ge=1, description="ID of the weather record."),
) -> DeleteRecordResponse:
    """Permanently delete a saved weather record by ID."""
    delete_weather_record(db, record_id)
    return DeleteRecordResponse(
        deleted=True,
        id=record_id,
        message=f"Weather record {record_id} deleted permanently.",
    )
