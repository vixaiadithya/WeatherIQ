"""Reproducibility, leak-free preprocessing, and model serialization tests for WeatherIQ ML."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from xgboost import XGBRegressor

from app.ml.data_loader import DEFAULT_DATASET_CSV, clean_era5_dataframe
from app.ml.preprocessing import (
    FEATURE_COLUMNS,
    TARGET_PRECIP_COLUMN,
    TARGET_TEMP_COLUMN,
    build_feature_matrix,
    split_chronological,
)
from app.ml.train import RANDOM_STATE, run_training_pipeline


def _build_synthetic_daily_df(days: int = 120, start: str = "2022-10-01") -> pd.DataFrame:
    """Create deterministic daily weather rows strictly for unit-testing preprocessing/training."""
    dates = pd.date_range(start, periods=days, freq="D")
    idx = np.arange(days, dtype=float)
    temp_mean = 28.0 + 2.0 * np.sin(2.0 * np.pi * idx / 30.0)
    return pd.DataFrame(
        {
            "date": dates.strftime("%Y-%m-%d"),
            "temp_mean_c": temp_mean,
            "temp_max_c": temp_mean + 2.5,
            "temp_min_c": temp_mean - 2.0,
            "humidity_mean_pct": 75.0 + 5.0 * np.cos(idx / 7.0),
            "pressure_msl_mean_hpa": 1009.0 + 1.5 * np.sin(idx / 10.0),
            "surface_pressure_mean_hpa": 1007.5 + 1.5 * np.sin(idx / 10.0),
            "wind_speed_max_kmh": 16.0 + np.sin(idx / 5.0),
            "wind_speed_mean_kmh": 11.0 + np.sin(idx / 5.0),
            "wind_direction_deg": (idx * 15.0) % 360.0,
            "cloud_cover_mean_pct": 40.0 + (idx % 40.0),
            "precip_sum_mm": np.where(idx % 5 == 0, 4.2, 0.0),
            "rain_sum_mm": np.where(idx % 5 == 0, 4.2, 0.0),
            "weather_code": np.where(idx % 5 == 0, 61, 2),
        }
    )


def test_clean_era5_dataframe_removes_duplicates_and_invalid_rows() -> None:
    """Verify duplicate timestamps and unphysical observations are dropped, never imputed."""
    raw = _build_synthetic_daily_df(days=10)
    duplicate = raw.iloc[[0]].copy()
    invalid_humidity = raw.iloc[[1]].copy()
    invalid_humidity["date"] = "2022-10-20"
    invalid_humidity["humidity_mean_pct"] = 140.0

    combined = pd.concat([raw, duplicate, invalid_humidity], ignore_index=True)
    cleaned, dup_count, invalid_count = clean_era5_dataframe(combined)

    assert dup_count == 1
    assert invalid_count == 1
    assert len(cleaned) == 10
    assert cleaned["date"].is_unique


def test_feature_matrix_prevents_target_leakage_and_handles_calendar_gaps() -> None:
    """Verify lag features stay strictly causal and calendar gaps never bridge targets."""
    raw = _build_synthetic_daily_df(days=40, start="2023-01-01")
    # Drop one day in the middle to verify contiguous-calendar guard
    raw_with_gap = raw.drop(index=25).reset_index(drop=True)

    features = build_feature_matrix(raw_with_gap, include_targets=True)
    assert features[list(FEATURE_COLUMNS)].isna().sum().sum() == 0

    obs_dt = pd.to_datetime(features["observation_date"])
    target_dt = pd.to_datetime(features["target_date"])
    assert (target_dt - obs_dt).eq(pd.Timedelta(days=1)).all()
    # Day 24 ("2023-01-25") has target "2023-01-26" missing because index 25 was dropped
    assert "2023-01-25" not in set(features["observation_date"])


def test_chronological_split_is_strictly_ordered() -> None:
    """Verify train < validation < test without temporal overlap on the real Chennai dataset."""
    raw = pd.read_csv(DEFAULT_DATASET_CSV)
    features = build_feature_matrix(raw, include_targets=True)
    splits = split_chronological(features)

    assert len(splits.train) == 2909
    assert len(splits.validation) == 365
    assert len(splits.test) == 730
    assert splits.train["observation_date"].max() < splits.validation["observation_date"].min()
    assert splits.validation["observation_date"].max() < splits.test["observation_date"].min()


def test_cpu_training_reproducibility_and_joblib_serialization(tmp_path: Path) -> None:
    """Verify CPU-only RandomForest/XGBoost reproducibility and joblib round-trip stability."""
    df = _build_synthetic_daily_df(days=90, start="2022-01-01")
    features = build_feature_matrix(df, include_targets=True)
    X = features[list(FEATURE_COLUMNS)].to_numpy(dtype=float)
    y_temp = features[TARGET_TEMP_COLUMN].to_numpy(dtype=float)
    y_rain = features[TARGET_PRECIP_COLUMN].to_numpy(dtype=float)

    rf1 = RandomForestRegressor(n_estimators=20, max_depth=6, random_state=RANDOM_STATE, n_jobs=1)
    rf2 = RandomForestRegressor(n_estimators=20, max_depth=6, random_state=RANDOM_STATE, n_jobs=1)
    rf1.fit(X, y_temp)
    rf2.fit(X, y_temp)
    np.testing.assert_allclose(rf1.predict(X), rf2.predict(X))

    xgb = XGBRegressor(
        n_estimators=20,
        max_depth=3,
        learning_rate=0.05,
        tree_method="hist",
        device="cpu",
        random_state=RANDOM_STATE,
        n_jobs=1,
    )
    xgb.fit(X, y_rain)

    rf_path = tmp_path / "rf.joblib"
    xgb_path = tmp_path / "xgb.joblib"
    joblib.dump(rf1, rf_path)
    joblib.dump(xgb, xgb_path)

    loaded_rf = joblib.load(rf_path)
    loaded_xgb = joblib.load(xgb_path)
    np.testing.assert_allclose(rf1.predict(X), loaded_rf.predict(X))
    np.testing.assert_allclose(xgb.predict(X), loaded_xgb.predict(X))


def test_training_pipeline_end_to_end_saves_artifacts_and_metrics(tmp_path: Path) -> None:
    """Verify full pipeline produces valid serialized artifacts and evaluation JSON cleanly."""
    models_dir = tmp_path / "models"
    reports_dir = tmp_path / "reports"
    report = run_training_pipeline(
        dataset_csv=DEFAULT_DATASET_CSV,
        models_dir=models_dir,
        reports_dir=reports_dir,
        generate_plots=False,
    )

    for artifact in (
        "temp_rf.joblib",
        "temp_xgb.joblib",
        "rain_reg_rf.joblib",
        "rain_reg_xgb.joblib",
        "rain_clf_rf.joblib",
        "rain_clf_xgb.joblib",
        "preprocessing_config.json",
        "evaluation_report.json",
    ):
        assert (models_dir / artifact).exists()

    saved_report = json.loads((models_dir / "evaluation_report.json").read_text(encoding="utf-8"))
    assert saved_report["training_environment"]["xgboost_device"] == "cpu"
    assert saved_report["training_environment"]["xgboost_tree_method"] == "hist"
    assert report["dataset"]["test_rows"] == 730


def test_zero_pandas_inference_features_match_pandas_pipeline() -> None:
    """Verify lightweight NumPy inference feature builder matches build_feature_matrix exactly."""
    from datetime import date
    from app.ml.features import build_inference_feature_vector

    raw_df = pd.read_csv(DEFAULT_DATASET_CSV)
    pandas_features = build_feature_matrix(raw_df, include_targets=True)
    sample_records = raw_df.tail(450).to_dict(orient="records")

    for obs_iso in ("2025-01-15", "2025-06-15", "2025-11-15"):
        vec, resolved_obs, resolved_target, _obs = build_inference_feature_vector(
            sample_records, observation_date=date.fromisoformat(obs_iso)
        )
        expected_row = (
            pandas_features.loc[pandas_features["observation_date"] == obs_iso, list(FEATURE_COLUMNS)]
            .to_numpy(dtype=float)
        )
        assert resolved_obs == obs_iso
        assert resolved_target == str(
            pandas_features.loc[pandas_features["observation_date"] == obs_iso, "target_date"].iloc[0]
        )
        np.testing.assert_allclose(vec, expected_row, rtol=0.0, atol=1e-12)
