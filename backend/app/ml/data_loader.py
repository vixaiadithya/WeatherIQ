"""Reproducible Open-Meteo ERA5 historical dataset collector and quality inspector."""

from __future__ import annotations

import json
import time
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import pandas as pd

OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

DEFAULT_LOCATION_NAME = "Chennai, India"
DEFAULT_LATITUDE = 13.0878
DEFAULT_LONGITUDE = 80.2785
DEFAULT_START_YEAR = 2015
DEFAULT_END_YEAR = 2025

ERA5_DAILY_VARIABLES: tuple[str, ...] = (
    "temperature_2m_mean",
    "temperature_2m_max",
    "temperature_2m_min",
    "relative_humidity_2m_mean",
    "pressure_msl_mean",
    "surface_pressure_mean",
    "wind_speed_10m_max",
    "wind_speed_10m_mean",
    "wind_direction_10m_dominant",
    "cloud_cover_mean",
    "precipitation_sum",
    "rain_sum",
    "weather_code",
)

RENAMED_COLUMNS: dict[str, str] = {
    "time": "date",
    "temperature_2m_mean": "temp_mean_c",
    "temperature_2m_max": "temp_max_c",
    "temperature_2m_min": "temp_min_c",
    "relative_humidity_2m_mean": "humidity_mean_pct",
    "pressure_msl_mean": "pressure_msl_mean_hpa",
    "surface_pressure_mean": "surface_pressure_mean_hpa",
    "wind_speed_10m_max": "wind_speed_max_kmh",
    "wind_speed_10m_mean": "wind_speed_mean_kmh",
    "wind_direction_10m_dominant": "wind_direction_deg",
    "cloud_cover_mean": "cloud_cover_mean_pct",
    "precipitation_sum": "precip_sum_mm",
    "rain_sum": "rain_sum_mm",
    "weather_code": "weather_code",
}

ML_DATA_DIR = Path(__file__).resolve().parent / "data"
DEFAULT_DATASET_CSV = ML_DATA_DIR / "chennai_era5_daily_2015_2025.csv"
DEFAULT_METADATA_JSON = ML_DATA_DIR / "chennai_era5_daily_2015_2025.meta.json"


@dataclass(frozen=True)
class DatasetQualityReport:
    """Structured quality and distribution summary for a cleaned daily ERA5 dataset."""

    location_name: str
    requested_latitude: float
    requested_longitude: float
    era5_grid_latitude: float | None
    era5_grid_longitude: float | None
    elevation_m: float | None
    timezone: str
    raw_row_count: int
    duplicate_rows_removed: int
    invalid_rows_removed: int
    cleaned_row_count: int
    start_date: str
    end_date: str
    expected_calendar_days: int
    missing_calendar_dates: list[str]
    missing_values_by_column: dict[str, int]
    rainy_days_gt_0mm: int
    rainy_days_ge_1mm: int
    feature_distributions: dict[str, dict[str, float]]


def _fetch_archive_year(
    client: httpx.Client,
    *,
    latitude: float,
    longitude: float,
    start_date: date,
    end_date: date,
    max_retries: int = 3,
) -> dict[str, Any]:
    """Fetch one chunk of Open-Meteo ERA5 daily observations with bounded retries."""
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "timezone": "auto",
        "models": "era5",
        "daily": ",".join(ERA5_DAILY_VARIABLES),
    }

    last_error: Exception | None = None
    for attempt in range(max_retries):
        try:
            response = client.get(OPEN_METEO_ARCHIVE_URL, params=params)
            if response.status_code in {429, 502, 503, 504}:
                time.sleep(1.0 * (attempt + 1))
                continue
            response.raise_for_status()
            payload = response.json()
            if payload.get("error") is True:
                raise RuntimeError(str(payload.get("reason") or "Open-Meteo returned an error."))
            return payload
        except Exception as exc:
            last_error = exc
            if attempt < max_retries - 1:
                time.sleep(0.75 * (attempt + 1))

    raise RuntimeError(
        f"Failed to fetch ERA5 data for {start_date}..{end_date}: {last_error}"
    ) from last_error


def clean_era5_dataframe(raw_df: pd.DataFrame) -> tuple[pd.DataFrame, int, int]:
    """Validate and clean raw daily ERA5 rows without fabricating values.

    Returns `(cleaned_df, duplicate_rows_removed, invalid_rows_removed)`.
    """
    df = raw_df.copy()
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df = df.sort_values("date", kind="mergesort")

    before_dedup = len(df)
    df = df.dropna(subset=["date"]).drop_duplicates(subset=["date"], keep="first")
    duplicate_rows_removed = before_dedup - len(df)

    numeric_cols = [col for col in RENAMED_COLUMNS.values() if col != "date"]
    for col in numeric_cols:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    valid_mask = pd.Series(True, index=df.index)
    required_cols = [
        "temp_mean_c",
        "temp_max_c",
        "temp_min_c",
        "humidity_mean_pct",
        "pressure_msl_mean_hpa",
        "wind_speed_max_kmh",
        "wind_speed_mean_kmh",
        "wind_direction_deg",
        "cloud_cover_mean_pct",
        "precip_sum_mm",
    ]
    for col in required_cols:
        valid_mask &= df[col].notna()

    # Physical range validation (no invented clamping/imputation; invalid rows are dropped)
    valid_mask &= (df["temp_min_c"] <= df["temp_mean_c"] + 1e-6) & (
        df["temp_mean_c"] <= df["temp_max_c"] + 1e-6
    )
    valid_mask &= df["humidity_mean_pct"].between(0.0, 100.0)
    valid_mask &= df["cloud_cover_mean_pct"].between(0.0, 100.0)
    valid_mask &= df["pressure_msl_mean_hpa"].between(850.0, 1085.0)
    valid_mask &= df["wind_speed_max_kmh"] >= 0.0
    valid_mask &= df["wind_speed_mean_kmh"] >= 0.0
    valid_mask &= df["wind_direction_deg"].between(0.0, 360.0)
    valid_mask &= df["precip_sum_mm"] >= 0.0

    invalid_rows_removed = int((~valid_mask).sum())
    cleaned = df.loc[valid_mask].copy()
    cleaned["date"] = cleaned["date"].dt.strftime("%Y-%m-%d")
    cleaned = cleaned.reset_index(drop=True)
    return cleaned, duplicate_rows_removed, invalid_rows_removed


def inspect_cleaned_dataset(
    cleaned_df: pd.DataFrame,
    *,
    location_name: str = DEFAULT_LOCATION_NAME,
    requested_latitude: float = DEFAULT_LATITUDE,
    requested_longitude: float = DEFAULT_LONGITUDE,
    era5_grid_latitude: float | None = None,
    era5_grid_longitude: float | None = None,
    elevation_m: float | None = None,
    timezone_name: str = "Asia/Kolkata",
    raw_row_count: int | None = None,
    duplicate_rows_removed: int = 0,
    invalid_rows_removed: int = 0,
) -> DatasetQualityReport:
    """Compute row count, date coverage, null counts, and numeric distributions."""
    parsed_dates = pd.to_datetime(cleaned_df["date"])
    min_date = parsed_dates.min().date()
    max_date = parsed_dates.max().date()
    expected_range = pd.date_range(min_date, max_date, freq="D")
    missing_dates = sorted(
        d.strftime("%Y-%m-%d") for d in expected_range.difference(parsed_dates)
    )

    missing_by_col = {col: int(cleaned_df[col].isna().sum()) for col in cleaned_df.columns}

    dist_cols = [
        "temp_mean_c",
        "temp_max_c",
        "temp_min_c",
        "humidity_mean_pct",
        "pressure_msl_mean_hpa",
        "wind_speed_max_kmh",
        "wind_speed_mean_kmh",
        "wind_direction_deg",
        "cloud_cover_mean_pct",
        "precip_sum_mm",
    ]
    distributions: dict[str, dict[str, float]] = {}
    for col in dist_cols:
        series = cleaned_df[col].dropna()
        distributions[col] = {
            "mean": round(float(series.mean()), 3),
            "std": round(float(series.std(ddof=1)), 3),
            "min": round(float(series.min()), 3),
            "p25": round(float(series.quantile(0.25)), 3),
            "median": round(float(series.median()), 3),
            "p75": round(float(series.quantile(0.75)), 3),
            "max": round(float(series.max()), 3),
        }

    return DatasetQualityReport(
        location_name=location_name,
        requested_latitude=requested_latitude,
        requested_longitude=requested_longitude,
        era5_grid_latitude=era5_grid_latitude,
        era5_grid_longitude=era5_grid_longitude,
        elevation_m=elevation_m,
        timezone=timezone_name,
        raw_row_count=raw_row_count if raw_row_count is not None else len(cleaned_df),
        duplicate_rows_removed=duplicate_rows_removed,
        invalid_rows_removed=invalid_rows_removed,
        cleaned_row_count=len(cleaned_df),
        start_date=min_date.isoformat(),
        end_date=max_date.isoformat(),
        expected_calendar_days=len(expected_range),
        missing_calendar_dates=missing_dates,
        missing_values_by_column=missing_by_col,
        rainy_days_gt_0mm=int((cleaned_df["precip_sum_mm"] > 0.0).sum()),
        rainy_days_ge_1mm=int((cleaned_df["precip_sum_mm"] >= 1.0).sum()),
        feature_distributions=distributions,
    )


def collect_chennai_era5_dataset(
    *,
    latitude: float = DEFAULT_LATITUDE,
    longitude: float = DEFAULT_LONGITUDE,
    start_year: int = DEFAULT_START_YEAR,
    end_year: int = DEFAULT_END_YEAR,
    csv_path: Path = DEFAULT_DATASET_CSV,
    metadata_path: Path = DEFAULT_METADATA_JSON,
) -> tuple[pd.DataFrame, DatasetQualityReport]:
    """Download 2015–2025 Chennai ERA5 daily data in annual chunks, clean, and save CSV + metadata."""
    chunk_frames: list[pd.DataFrame] = []
    meta_sample: dict[str, Any] = {}

    with httpx.Client(timeout=httpx.Timeout(20.0)) as client:
        for year in range(start_year, end_year + 1):
            payload = _fetch_archive_year(
                client,
                latitude=latitude,
                longitude=longitude,
                start_date=date(year, 1, 1),
                end_date=date(year, 12, 31),
            )
            if not meta_sample:
                meta_sample = {
                    "era5_grid_latitude": payload.get("latitude"),
                    "era5_grid_longitude": payload.get("longitude"),
                    "elevation_m": payload.get("elevation"),
                    "timezone": payload.get("timezone", "Asia/Kolkata"),
                    "daily_units": payload.get("daily_units", {}),
                }

            daily = payload.get("daily")
            if not isinstance(daily, dict) or not isinstance(daily.get("time"), list):
                raise RuntimeError(f"Missing daily time array in ERA5 response for {year}.")

            year_df = pd.DataFrame(daily)
            year_df = year_df.rename(columns=RENAMED_COLUMNS)
            chunk_frames.append(year_df)

    raw_df = pd.concat(chunk_frames, ignore_index=True)
    raw_row_count = len(raw_df)
    cleaned_df, dup_removed, invalid_removed = clean_era5_dataframe(raw_df)

    report = inspect_cleaned_dataset(
        cleaned_df,
        location_name=DEFAULT_LOCATION_NAME,
        requested_latitude=latitude,
        requested_longitude=longitude,
        era5_grid_latitude=meta_sample.get("era5_grid_latitude"),
        era5_grid_longitude=meta_sample.get("era5_grid_longitude"),
        elevation_m=meta_sample.get("elevation_m"),
        timezone_name=str(meta_sample.get("timezone") or "Asia/Kolkata"),
        raw_row_count=raw_row_count,
        duplicate_rows_removed=dup_removed,
        invalid_rows_removed=invalid_removed,
    )

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    cleaned_df.to_csv(csv_path, index=False)

    metadata_payload = {
        "source": "Open-Meteo Historical Weather API (ERA5 Reanalysis)",
        "endpoint": OPEN_METEO_ARCHIVE_URL,
        "model": "era5",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "daily_units": meta_sample.get("daily_units", {}),
        "limitations": [
            "ERA5 reanalysis represents ~0.25-degree gridded spatial averages rather than single-station rain-gauge readings.",
            "Extreme convective coastal rainfall spikes can be smoothed relative to point gauge measurements.",
            "Historical archive updates typically lag 2-5 days behind real time.",
        ],
        "quality_report": asdict(report),
    }
    metadata_path.write_text(json.dumps(metadata_payload, indent=2), encoding="utf-8")
    return cleaned_df, report


def load_local_dataset(csv_path: Path = DEFAULT_DATASET_CSV) -> pd.DataFrame:
    """Load the saved local ERA5 CSV dataset for downstream preprocessing and training."""
    if not csv_path.exists():
        raise FileNotFoundError(
            f"Local ERA5 dataset not found at {csv_path}. Run `python -m app.ml.data_loader` first."
        )
    return pd.read_csv(csv_path)


if __name__ == "__main__":
    df, quality_report = collect_chennai_era5_dataset()
    print("=== WeatherIQ Phase 2: Chennai ERA5 Dataset Quality Report ===")
    print(json.dumps(asdict(quality_report), indent=2))
    print(f"Saved cleaned CSV to: {DEFAULT_DATASET_CSV}")
    print(f"Saved metadata JSON to: {DEFAULT_METADATA_JSON}")
