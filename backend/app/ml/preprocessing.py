"""Leak-free causal feature engineering and chronological dataset splitting."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.ml.features import FEATURE_COLUMNS

TRAIN_END_DATE = "2022-12-31"
VALIDATION_START_DATE = "2023-01-01"
VALIDATION_END_DATE = "2023-12-31"
TEST_START_DATE = "2024-01-01"

TARGET_TEMP_COLUMN = "target_next_day_temp_mean_c"
TARGET_PRECIP_COLUMN = "target_next_day_precip_mm"
TARGET_RAIN_FLAG_COLUMN = "target_next_day_rain_occurred"


@dataclass(frozen=True)
class ChronologicalSplit:
    """Strictly time-ordered train, validation, and holdout test DataFrames."""

    train: pd.DataFrame
    validation: pd.DataFrame
    test: pd.DataFrame


def build_feature_matrix(
    raw_daily_df: pd.DataFrame,
    *,
    include_targets: bool = True,
) -> pd.DataFrame:
    """Engineer strictly causal lag, rolling, circular, and target features.

    When `include_targets=True`, aligns each row `t` to next-day (`t + 1`) targets
    only when consecutive calendar spacing (`1 day`) holds, preventing leakage across gaps.
    When `include_targets=False` (live inference on latest day `t`), preserves the latest row.
    """
    df = raw_daily_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date", kind="mergesort").drop_duplicates(subset=["date"])
    # Enforce a strictly contiguous daily calendar index without fabricating missing rows
    df = df.set_index("date").asfreq("D").reset_index()

    # Same-day physical & circular encodings
    df["temp_range_c"] = df["temp_max_c"] - df["temp_min_c"]
    wind_rad = np.deg2rad(df["wind_direction_deg"])
    df["wind_dir_sin"] = np.sin(wind_rad)
    df["wind_dir_cos"] = np.cos(wind_rad)

    # Strictly causal lags (computed from past rows only)
    df["temp_mean_lag1"] = df["temp_mean_c"].shift(1)
    df["temp_mean_lag3"] = df["temp_mean_c"].shift(3)
    df["temp_mean_lag7"] = df["temp_mean_c"].shift(7)
    df["temp_max_lag1"] = df["temp_max_c"].shift(1)
    df["temp_min_lag1"] = df["temp_min_c"].shift(1)
    df["humidity_lag1"] = df["humidity_mean_pct"].shift(1)
    df["pressure_lag1"] = df["pressure_msl_mean_hpa"].shift(1)
    df["pressure_change_1d"] = df["pressure_msl_mean_hpa"] - df["pressure_lag1"]
    df["cloud_cover_lag1"] = df["cloud_cover_mean_pct"].shift(1)
    df["precip_lag1"] = df["precip_sum_mm"].shift(1)

    # Causal rolling windows ending at day t (only uses [t-w+1 .. t])
    df["temp_mean_roll7"] = df["temp_mean_c"].rolling(window=7, min_periods=7).mean()
    df["temp_std_roll7"] = df["temp_mean_c"].rolling(window=7, min_periods=7).std(ddof=1)
    df["humidity_roll7"] = df["humidity_mean_pct"].rolling(window=7, min_periods=7).mean()
    df["pressure_roll7"] = df["pressure_msl_mean_hpa"].rolling(window=7, min_periods=7).mean()
    df["precip_sum_roll7"] = df["precip_sum_mm"].rolling(window=7, min_periods=7).sum()
    df["precip_sum_roll14"] = df["precip_sum_mm"].rolling(window=14, min_periods=14).sum()

    # Target date t+1 calendar encodings (purely deterministic calendar math)
    target_dates = df["date"] + pd.Timedelta(days=1)
    df["target_date"] = target_dates.dt.strftime("%Y-%m-%d")
    df["target_month"] = target_dates.dt.month.astype(int)
    df["target_day_of_year"] = target_dates.dt.dayofyear.astype(int)
    df["target_month_sin"] = np.sin(2.0 * np.pi * df["target_month"] / 12.0)
    df["target_month_cos"] = np.cos(2.0 * np.pi * df["target_month"] / 12.0)
    df["target_doy_sin"] = np.sin(2.0 * np.pi * df["target_day_of_year"] / 365.25)
    df["target_doy_cos"] = np.cos(2.0 * np.pi * df["target_day_of_year"] / 365.25)

    required_cols = list(FEATURE_COLUMNS)
    if include_targets:
        next_date = df["date"].shift(-1)
        is_next_day = (next_date - df["date"]) == pd.Timedelta(days=1)

        df[TARGET_TEMP_COLUMN] = df["temp_mean_c"].shift(-1).where(is_next_day)
        df[TARGET_PRECIP_COLUMN] = df["precip_sum_mm"].shift(-1).where(is_next_day)
        df[TARGET_RAIN_FLAG_COLUMN] = (df[TARGET_PRECIP_COLUMN] >= 1.0).astype("float")
        df.loc[~is_next_day, TARGET_RAIN_FLAG_COLUMN] = np.nan

        required_cols.extend(
            [TARGET_TEMP_COLUMN, TARGET_PRECIP_COLUMN, TARGET_RAIN_FLAG_COLUMN]
        )

    feature_df = df.dropna(subset=required_cols).copy()
    feature_df["observation_date"] = feature_df["date"].dt.strftime("%Y-%m-%d")
    return feature_df.reset_index(drop=True)


def split_chronological(
    feature_df: pd.DataFrame,
    *,
    train_end_date: str = TRAIN_END_DATE,
    validation_start_date: str = VALIDATION_START_DATE,
    validation_end_date: str = VALIDATION_END_DATE,
    test_start_date: str = TEST_START_DATE,
) -> ChronologicalSplit:
    """Split engineered dataset into chronological train, validation, and test sets."""
    obs_dates = pd.to_datetime(feature_df["observation_date"])
    train_mask = obs_dates <= pd.Timestamp(train_end_date)
    val_mask = (obs_dates >= pd.Timestamp(validation_start_date)) & (
        obs_dates <= pd.Timestamp(validation_end_date)
    )
    test_mask = obs_dates >= pd.Timestamp(test_start_date)

    train_df = feature_df.loc[train_mask].reset_index(drop=True)
    val_df = feature_df.loc[val_mask].reset_index(drop=True)
    test_df = feature_df.loc[test_mask].reset_index(drop=True)

    if train_df.empty or val_df.empty or test_df.empty:
        raise ValueError(
            "Chronological split produced an empty partition. "
            f"Counts: train={len(train_df)}, val={len(val_df)}, test={len(test_df)}."
        )

    # Guard against any overlap across splits
    assert train_df["observation_date"].max() < val_df["observation_date"].min()
    assert val_df["observation_date"].max() < test_df["observation_date"].min()

    return ChronologicalSplit(train=train_df, validation=val_df, test=test_df)
