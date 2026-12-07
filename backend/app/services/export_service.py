"""CSV and JSON export utilities with CSV formula-injection neutralization."""

import csv
import io
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import RecordNotFoundError, ValidationDomainError
from app.models.weather_record import WeatherRecord

UNITS_METADATA: dict[str, str] = {
    "latitude_deg": "decimal degrees",
    "longitude_deg": "decimal degrees",
    "temperature_c": "°C",
    "feels_like_c": "°C",
    "temp_min_c": "°C",
    "temp_max_c": "°C",
    "humidity_percent": "%",
    "wind_speed_kmh": "km/h",
    "precipitation_mm": "mm",
    "pressure_hpa": "hPa",
}

CSV_COLUMNS: list[str] = [
    "id",
    "location_name",
    "resolved_name",
    "country",
    "latitude_deg",
    "longitude_deg",
    "query_type",
    "start_date",
    "end_date",
    "timezone",
    "temperature_c",
    "feels_like_c",
    "temp_min_c",
    "temp_max_c",
    "humidity_percent",
    "wind_speed_kmh",
    "precipitation_mm",
    "pressure_hpa",
    "condition",
    "notes",
    "created_at",
    "updated_at",
]

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: Any) -> Any:
    """Neutralize spreadsheet formula injection on string values while preserving numeric types."""
    if value is None:
        return ""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value

    text = str(value)
    if text and (text[0] in _FORMULA_PREFIXES or text.lstrip()[:1] in ("=", "+", "-", "@")):
        return f"'{text}"
    return text


def parse_record_ids(ids_param: str | None) -> list[int] | None:
    """Parse an optional comma-separated list of positive record IDs."""
    if ids_param is None or not ids_param.strip():
        return None

    parsed: list[int] = []
    for raw_token in ids_param.split(","):
        token = raw_token.strip()
        if not token:
            continue
        try:
            record_id = int(token)
        except ValueError as exc:
            raise ValidationDomainError(
                f"Invalid record ID '{token}' in 'ids' parameter; expected integers."
            ) from exc
        if record_id <= 0:
            raise ValidationDomainError("Record IDs in 'ids' parameter must be positive integers.")
        parsed.append(record_id)

    if not parsed:
        return None
    return list(dict.fromkeys(parsed))


def load_records_for_export(db: Session, record_ids: list[int] | None) -> list[WeatherRecord]:
    """Fetch all records or the requested subset of IDs ordered by creation time."""
    stmt = select(WeatherRecord).order_by(WeatherRecord.created_at.desc(), WeatherRecord.id.desc())
    if record_ids is not None:
        stmt = stmt.where(WeatherRecord.id.in_(record_ids))

    records = list(db.scalars(stmt).all())
    if record_ids is not None and len(records) == 0:
        raise RecordNotFoundError("None of the requested record IDs were found for export.")
    return records


def _extract_weather_summary(record: WeatherRecord) -> dict[str, Any]:
    """Extract normalized weather metrics and units summary from a stored Open-Meteo snapshot."""
    snapshot = record.weather_snapshot_json if isinstance(record.weather_snapshot_json, dict) else {}
    summary: dict[str, Any] = {
        "timezone": snapshot.get("timezone"),
        "temperature_c": None,
        "feels_like_c": None,
        "temp_min_c": None,
        "temp_max_c": None,
        "humidity_percent": None,
        "wind_speed_kmh": None,
        "precipitation_mm": None,
        "pressure_hpa": None,
        "condition": None,
    }

    if record.query_type == "current":
        summary["temperature_c"] = snapshot.get("temperature_c")
        summary["feels_like_c"] = snapshot.get("feels_like_c")
        summary["humidity_percent"] = snapshot.get("humidity_percent")
        summary["wind_speed_kmh"] = snapshot.get("wind_speed_kmh")
        summary["precipitation_mm"] = snapshot.get("precipitation_mm")
        summary["pressure_hpa"] = snapshot.get("pressure_hpa")
        summary["condition"] = snapshot.get("condition")
        return summary

    daily = snapshot.get("daily")
    if isinstance(daily, list) and daily:
        mins = [d.get("temp_min_c") for d in daily if isinstance(d, dict) and d.get("temp_min_c") is not None]
        maxs = [d.get("temp_max_c") for d in daily if isinstance(d, dict) and d.get("temp_max_c") is not None]
        precips = [
            d.get("precipitation_sum_mm")
            for d in daily
            if isinstance(d, dict) and d.get("precipitation_sum_mm") is not None
        ]
        conditions = [
            d.get("condition")
            for d in daily
            if isinstance(d, dict) and d.get("condition") and d.get("condition") != "Unavailable"
        ]
        summary["temp_min_c"] = min(mins) if mins else None
        summary["temp_max_c"] = max(maxs) if maxs else None
        summary["precipitation_mm"] = round(sum(precips), 2) if precips else None
        summary["condition"] = conditions[0] if conditions else None

    return summary


def build_csv_export(records: list[WeatherRecord]) -> str:
    """Render WeatherRecord entries as a formula-safe CSV string with unit headers."""
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=CSV_COLUMNS, lineterminator="\n")
    writer.writeheader()

    for record in records:
        summary = _extract_weather_summary(record)
        row = {
            "id": record.id,
            "location_name": record.location_name,
            "resolved_name": record.resolved_name,
            "country": record.country,
            "latitude_deg": record.latitude,
            "longitude_deg": record.longitude,
            "query_type": record.query_type,
            "start_date": record.start_date.isoformat() if record.start_date else "",
            "end_date": record.end_date.isoformat() if record.end_date else "",
            "timezone": summary["timezone"],
            "temperature_c": summary["temperature_c"],
            "feels_like_c": summary["feels_like_c"],
            "temp_min_c": summary["temp_min_c"],
            "temp_max_c": summary["temp_max_c"],
            "humidity_percent": summary["humidity_percent"],
            "wind_speed_kmh": summary["wind_speed_kmh"],
            "precipitation_mm": summary["precipitation_mm"],
            "pressure_hpa": summary["pressure_hpa"],
            "condition": summary["condition"],
            "notes": record.notes,
            "created_at": record.created_at.isoformat() if record.created_at else "",
            "updated_at": record.updated_at.isoformat() if record.updated_at else "",
        }
        writer.writerow({k: sanitize_csv_cell(v) for k, v in row.items()})

    return buffer.getvalue()


def build_json_export(records: list[WeatherRecord]) -> dict[str, Any]:
    """Render WeatherRecord entries as a structured JSON export payload with units."""
    exported_items: list[dict[str, Any]] = []
    for record in records:
        exported_items.append(
            {
                "id": record.id,
                "location_name": record.location_name,
                "resolved_name": record.resolved_name,
                "country": record.country,
                "latitude_deg": record.latitude,
                "longitude_deg": record.longitude,
                "query_type": record.query_type,
                "start_date": record.start_date.isoformat() if record.start_date else None,
                "end_date": record.end_date.isoformat() if record.end_date else None,
                "notes": record.notes,
                "weather_summary": _extract_weather_summary(record),
                "weather_snapshot_json": record.weather_snapshot_json,
                "created_at": record.created_at.isoformat() if record.created_at else None,
                "updated_at": record.updated_at.isoformat() if record.updated_at else None,
            }
        )

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "count": len(exported_items),
        "units": UNITS_METADATA,
        "attribution": "Weather data powered by Open-Meteo (https://open-meteo.com/)",
        "records": exported_items,
    }
