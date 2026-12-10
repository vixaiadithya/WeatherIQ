"""Zero-pandas feature vector construction for low-memory ML inference."""

from __future__ import annotations

import math
from datetime import date, timedelta
from typing import Any

import numpy as np

FEATURE_COLUMNS: tuple[str, ...] = (
    # Day t current daily observations
    "temp_mean_c",
    "temp_max_c",
    "temp_min_c",
    "temp_range_c",
    "humidity_mean_pct",
    "pressure_msl_mean_hpa",
    "wind_speed_max_kmh",
    "wind_speed_mean_kmh",
    "wind_dir_sin",
    "wind_dir_cos",
    "cloud_cover_mean_pct",
    "precip_sum_mm",
    # Strictly past lags (observations <= t)
    "temp_mean_lag1",
    "temp_mean_lag3",
    "temp_mean_lag7",
    "temp_max_lag1",
    "temp_min_lag1",
    "humidity_lag1",
    "pressure_lag1",
    "pressure_change_1d",
    "cloud_cover_lag1",
    "precip_lag1",
    # Causal rolling statistics over days <= t
    "temp_mean_roll7",
    "temp_std_roll7",
    "humidity_roll7",
    "pressure_roll7",
    "precip_sum_roll7",
    "precip_sum_roll14",
    # Target day (t+1) calendar geometry (known ahead of time without leakage)
    "target_month",
    "target_day_of_year",
    "target_month_sin",
    "target_month_cos",
    "target_doy_sin",
    "target_doy_cos",
)

RAW_INPUT_FIELDS: tuple[str, ...] = (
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
)


def _to_float_or_none(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    return parsed if math.isfinite(parsed) else None


def build_inference_feature_vector(
    daily_records: list[dict[str, Any]],
    *,
    observation_date: date | None = None,
) -> tuple[np.ndarray, str, str, dict[str, Any]]:
    """Build an exact (1, 34) float64 feature vector using NumPy and stdlib only.

    Matches `preprocessing.build_feature_matrix` identically without importing pandas.
    When `observation_date` is omitted, selects the latest date with a complete
    contiguous 14-day historical window (`[t-13 .. t]`).
    """
    by_date: dict[date, dict[str, float]] = {}
    for raw in daily_records:
        raw_dt = raw.get("date")
        if not raw_dt:
            continue
        try:
            dt = date.fromisoformat(str(raw_dt)[:10])
        except ValueError:
            continue

        parsed_row: dict[str, float] = {}
        valid = True
        for field in RAW_INPUT_FIELDS:
            num = _to_float_or_none(raw.get(field))
            if num is None:
                valid = False
                break
            parsed_row[field] = num
        if valid:
            by_date[dt] = parsed_row

    if len(by_date) < 14:
        raise ValueError("Insufficient complete daily observations (minimum 14 required).")

    candidate_dates = (
        [observation_date]
        if observation_date is not None
        else sorted(by_date.keys(), reverse=True)
    )

    chosen_date: date | None = None
    window_14: list[dict[str, float]] = []
    for obs_dt in candidate_dates:
        window: list[dict[str, float]] = []
        complete = True
        for offset in range(13, -1, -1):
            row = by_date.get(obs_dt - timedelta(days=offset))
            if row is None:
                complete = False
                break
            window.append(row)
        if complete:
            chosen_date = obs_dt
            window_14 = window
            break

    if chosen_date is None:
        raise ValueError("Unable to find a contiguous 14-day daily window without missing values.")

    # window_14 indices: 0 = t-13, ..., 6 = t-7, ..., 10 = t-3, ..., 12 = t-1, 13 = t
    t0 = window_14[-1]
    lag1 = window_14[-2]
    lag3 = window_14[-4]
    lag7 = window_14[-8]
    win7 = window_14[-7:]

    target_dt = chosen_date + timedelta(days=1)
    target_month = float(target_dt.month)
    target_doy = float(target_dt.timetuple().tm_yday)
    wind_rad = math.radians(t0["wind_direction_deg"])

    temp_7 = [row["temp_mean_c"] for row in win7]
    hum_7 = [row["humidity_mean_pct"] for row in win7]
    pres_7 = [row["pressure_msl_mean_hpa"] for row in win7]
    precip_7 = [row["precip_sum_mm"] for row in win7]
    precip_14 = [row["precip_sum_mm"] for row in window_14]

    vec = np.array(
        [
            [
                t0["temp_mean_c"],
                t0["temp_max_c"],
                t0["temp_min_c"],
                t0["temp_max_c"] - t0["temp_min_c"],
                t0["humidity_mean_pct"],
                t0["pressure_msl_mean_hpa"],
                t0["wind_speed_max_kmh"],
                t0["wind_speed_mean_kmh"],
                math.sin(wind_rad),
                math.cos(wind_rad),
                t0["cloud_cover_mean_pct"],
                t0["precip_sum_mm"],
                lag1["temp_mean_c"],
                lag3["temp_mean_c"],
                lag7["temp_mean_c"],
                lag1["temp_max_c"],
                lag1["temp_min_c"],
                lag1["humidity_mean_pct"],
                lag1["pressure_msl_mean_hpa"],
                t0["pressure_msl_mean_hpa"] - lag1["pressure_msl_mean_hpa"],
                lag1["cloud_cover_mean_pct"],
                lag1["precip_sum_mm"],
                float(np.mean(temp_7)),
                float(np.std(temp_7, ddof=1)),
                float(np.mean(hum_7)),
                float(np.mean(pres_7)),
                float(np.sum(precip_7)),
                float(np.sum(precip_14)),
                target_month,
                target_doy,
                math.sin(2.0 * math.pi * target_month / 12.0),
                math.cos(2.0 * math.pi * target_month / 12.0),
                math.sin(2.0 * math.pi * target_doy / 365.25),
                math.cos(2.0 * math.pi * target_doy / 365.25),
            ]
        ],
        dtype=np.float64,
    )

    latest_obs = {
        "date": chosen_date.isoformat(),
        "temp_mean_c": round(t0["temp_mean_c"], 2),
        "temp_max_c": round(t0["temp_max_c"], 2),
        "temp_min_c": round(t0["temp_min_c"], 2),
        "humidity_mean_pct": round(t0["humidity_mean_pct"], 1),
        "pressure_msl_mean_hpa": round(t0["pressure_msl_mean_hpa"], 1),
        "wind_speed_mean_kmh": round(t0["wind_speed_mean_kmh"], 1),
        "cloud_cover_mean_pct": round(t0["cloud_cover_mean_pct"], 1),
        "precip_sum_mm": round(t0["precip_sum_mm"], 2),
    }
    return vec, chosen_date.isoformat(), target_dt.isoformat(), latest_obs
