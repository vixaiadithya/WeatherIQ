"""CPU-only training, validation tuning, and holdout evaluation pipeline."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from xgboost import XGBClassifier, XGBRegressor

from app.ml.data_loader import (
    DEFAULT_DATASET_CSV,
    DEFAULT_LATITUDE,
    DEFAULT_LOCATION_NAME,
    DEFAULT_LONGITUDE,
    load_local_dataset,
)
from app.ml.evaluation import (
    compute_classification_metrics,
    compute_regression_metrics,
    extract_feature_importance,
    find_optimal_f1_threshold,
    generate_evaluation_plots,
)
from app.ml.preprocessing import (
    FEATURE_COLUMNS,
    TARGET_PRECIP_COLUMN,
    TARGET_RAIN_FLAG_COLUMN,
    TARGET_TEMP_COLUMN,
    TEST_START_DATE,
    TRAIN_END_DATE,
    VALIDATION_END_DATE,
    VALIDATION_START_DATE,
    build_feature_matrix,
    split_chronological,
)

RANDOM_STATE = 42
ML_MODELS_DIR = Path(__file__).resolve().parent / "models"
ML_REPORTS_DIR = Path(__file__).resolve().parent / "reports"


def _tune_rf_regressor(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
    *,
    clip_non_negative: bool = False,
) -> tuple[dict[str, Any], dict[str, float]]:
    candidates = [
        {"n_estimators": 250, "max_depth": 8, "min_samples_leaf": 5, "max_features": 0.7},
        {"n_estimators": 350, "max_depth": 12, "min_samples_leaf": 3, "max_features": 0.7},
        {"n_estimators": 350, "max_depth": 14, "min_samples_leaf": 8, "max_features": "sqrt"},
        {"n_estimators": 400, "max_depth": 10, "min_samples_leaf": 5, "max_features": "sqrt"},
    ]
    best_params: dict[str, Any] = {}
    best_metrics: dict[str, float] = {}
    best_rmse = float("inf")

    for params in candidates:
        model = RandomForestRegressor(
            **params,
            n_jobs=-1,
            random_state=RANDOM_STATE,
        )
        model.fit(X_train, y_train)
        preds = model.predict(X_val)
        if clip_non_negative:
            preds = np.clip(preds, 0.0, None)
        metrics = compute_regression_metrics(y_val, preds)
        if metrics["rmse"] < best_rmse:
            best_rmse = metrics["rmse"]
            best_params = params
            best_metrics = metrics

    return best_params, best_metrics


def _tune_xgb_regressor(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
    *,
    clip_non_negative: bool = False,
) -> tuple[dict[str, Any], dict[str, float]]:
    candidates = [
        {"n_estimators": 250, "max_depth": 3, "learning_rate": 0.03, "subsample": 0.85, "colsample_bytree": 0.85, "reg_lambda": 2.0},
        {"n_estimators": 350, "max_depth": 3, "learning_rate": 0.03, "subsample": 0.8, "colsample_bytree": 0.8, "reg_lambda": 5.0},
        {"n_estimators": 250, "max_depth": 4, "learning_rate": 0.03, "subsample": 0.8, "colsample_bytree": 0.8, "reg_lambda": 5.0},
        {"n_estimators": 200, "max_depth": 5, "learning_rate": 0.04, "subsample": 0.8, "colsample_bytree": 0.75, "reg_lambda": 8.0},
    ]
    best_params: dict[str, Any] = {}
    best_metrics: dict[str, float] = {}
    best_rmse = float("inf")

    for params in candidates:
        model = XGBRegressor(
            **params,
            objective="reg:squarederror",
            tree_method="hist",
            device="cpu",
            n_jobs=-1,
            random_state=RANDOM_STATE,
        )
        model.fit(X_train, y_train)
        preds = model.predict(X_val)
        if clip_non_negative:
            preds = np.clip(preds, 0.0, None)
        metrics = compute_regression_metrics(y_val, preds)
        if metrics["rmse"] < best_rmse:
            best_rmse = metrics["rmse"]
            best_params = params
            best_metrics = metrics

    return best_params, best_metrics


def _tune_rf_classifier(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
) -> tuple[dict[str, Any], dict[str, float], float]:
    candidates = [
        {"n_estimators": 300, "max_depth": 8, "min_samples_leaf": 5, "class_weight": None},
        {"n_estimators": 300, "max_depth": 12, "min_samples_leaf": 8, "class_weight": None},
        {"n_estimators": 350, "max_depth": 10, "min_samples_leaf": 6, "class_weight": "balanced"},
    ]
    best_params: dict[str, Any] = {}
    best_metrics: dict[str, float] = {}
    best_threshold = 0.5
    best_auc = -1.0

    for params in candidates:
        model = RandomForestClassifier(
            **params,
            n_jobs=-1,
            random_state=RANDOM_STATE,
        )
        model.fit(X_train, y_train)
        probs = model.predict_proba(X_val)[:, 1]
        opt_thr = find_optimal_f1_threshold(y_val, probs)
        metrics = compute_classification_metrics(y_val, probs, threshold=opt_thr)
        if metrics["roc_auc"] > best_auc:
            best_auc = metrics["roc_auc"]
            best_params = params
            best_metrics = metrics
            best_threshold = opt_thr

    return best_params, best_metrics, best_threshold


def _tune_xgb_classifier(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
) -> tuple[dict[str, Any], dict[str, float], float]:
    pos = max(1, int(y_train.sum()))
    neg = max(1, int(len(y_train) - pos))
    bal_weight = round(neg / pos, 3)

    candidates = [
        {"n_estimators": 200, "max_depth": 3, "learning_rate": 0.03, "subsample": 0.85, "colsample_bytree": 0.85, "reg_lambda": 3.0, "scale_pos_weight": 1.0},
        {"n_estimators": 300, "max_depth": 4, "learning_rate": 0.03, "subsample": 0.8, "colsample_bytree": 0.8, "reg_lambda": 5.0, "scale_pos_weight": 1.0},
        {"n_estimators": 250, "max_depth": 3, "learning_rate": 0.03, "subsample": 0.8, "colsample_bytree": 0.8, "reg_lambda": 5.0, "scale_pos_weight": bal_weight},
    ]
    best_params: dict[str, Any] = {}
    best_metrics: dict[str, float] = {}
    best_threshold = 0.5
    best_auc = -1.0

    for params in candidates:
        model = XGBClassifier(
            **params,
            objective="binary:logistic",
            eval_metric="logloss",
            tree_method="hist",
            device="cpu",
            n_jobs=-1,
            random_state=RANDOM_STATE,
        )
        model.fit(X_train, y_train)
        probs = model.predict_proba(X_val)[:, 1]
        opt_thr = find_optimal_f1_threshold(y_val, probs)
        metrics = compute_classification_metrics(y_val, probs, threshold=opt_thr)
        if metrics["roc_auc"] > best_auc:
            best_auc = metrics["roc_auc"]
            best_params = params
            best_metrics = metrics
            best_threshold = opt_thr

    return best_params, best_metrics, best_threshold


def run_training_pipeline(
    *,
    dataset_csv: Path = DEFAULT_DATASET_CSV,
    models_dir: Path = ML_MODELS_DIR,
    reports_dir: Path = ML_REPORTS_DIR,
    generate_plots: bool = True,
) -> dict[str, Any]:
    """Train Random Forest and XGBoost on CPU, evaluate on 2024–2025 holdout, and serialize artifacts."""
    raw_df = load_local_dataset(dataset_csv)
    feature_df = build_feature_matrix(raw_df, include_targets=True)
    splits = split_chronological(feature_df)

    feature_list = list(FEATURE_COLUMNS)
    X_train = splits.train[feature_list].to_numpy(dtype=float)
    X_val = splits.validation[feature_list].to_numpy(dtype=float)
    X_test = splits.test[feature_list].to_numpy(dtype=float)

    train_val_df = pd.concat([splits.train, splits.validation], ignore_index=True)
    X_train_val = train_val_df[feature_list].to_numpy(dtype=float)

    # Targets
    y_temp_train = splits.train[TARGET_TEMP_COLUMN].to_numpy(dtype=float)
    y_temp_val = splits.validation[TARGET_TEMP_COLUMN].to_numpy(dtype=float)
    y_temp_train_val = train_val_df[TARGET_TEMP_COLUMN].to_numpy(dtype=float)
    y_temp_test = splits.test[TARGET_TEMP_COLUMN].to_numpy(dtype=float)

    y_rain_train = splits.train[TARGET_PRECIP_COLUMN].to_numpy(dtype=float)
    y_rain_val = splits.validation[TARGET_PRECIP_COLUMN].to_numpy(dtype=float)
    y_rain_train_val = train_val_df[TARGET_PRECIP_COLUMN].to_numpy(dtype=float)
    y_rain_test = splits.test[TARGET_PRECIP_COLUMN].to_numpy(dtype=float)

    y_clf_train = splits.train[TARGET_RAIN_FLAG_COLUMN].to_numpy(dtype=int)
    y_clf_val = splits.validation[TARGET_RAIN_FLAG_COLUMN].to_numpy(dtype=int)
    y_clf_train_val = train_val_df[TARGET_RAIN_FLAG_COLUMN].to_numpy(dtype=int)
    y_clf_test = splits.test[TARGET_RAIN_FLAG_COLUMN].to_numpy(dtype=int)

    # 1. Tune hyperparameters strictly on 2023 validation set
    rf_temp_params, rf_temp_val_metrics = _tune_rf_regressor(X_train, y_temp_train, X_val, y_temp_val)
    xgb_temp_params, xgb_temp_val_metrics = _tune_xgb_regressor(X_train, y_temp_train, X_val, y_temp_val)

    rf_rain_params, rf_rain_val_metrics = _tune_rf_regressor(
        X_train, y_rain_train, X_val, y_rain_val, clip_non_negative=True
    )
    xgb_rain_params, xgb_rain_val_metrics = _tune_xgb_regressor(
        X_train, y_rain_train, X_val, y_rain_val, clip_non_negative=True
    )

    rf_clf_params, rf_clf_val_metrics, rf_clf_threshold = _tune_rf_classifier(
        X_train, y_clf_train, X_val, y_clf_val
    )
    xgb_clf_params, xgb_clf_val_metrics, xgb_clf_threshold = _tune_xgb_classifier(
        X_train, y_clf_train, X_val, y_clf_val
    )

    # 2. Refit winning hyperparameters on train + val (2015–2023) before final untouched holdout evaluation
    rf_temp_model = RandomForestRegressor(**rf_temp_params, n_jobs=-1, random_state=RANDOM_STATE)
    rf_temp_model.fit(X_train_val, y_temp_train_val)

    xgb_temp_model = XGBRegressor(
        **xgb_temp_params,
        objective="reg:squarederror",
        tree_method="hist",
        device="cpu",
        n_jobs=-1,
        random_state=RANDOM_STATE,
    )
    xgb_temp_model.fit(X_train_val, y_temp_train_val)

    rf_rain_model = RandomForestRegressor(**rf_rain_params, n_jobs=-1, random_state=RANDOM_STATE)
    rf_rain_model.fit(X_train_val, y_rain_train_val)

    xgb_rain_model = XGBRegressor(
        **xgb_rain_params,
        objective="reg:squarederror",
        tree_method="hist",
        device="cpu",
        n_jobs=-1,
        random_state=RANDOM_STATE,
    )
    xgb_rain_model.fit(X_train_val, y_rain_train_val)

    rf_clf_model = RandomForestClassifier(**rf_clf_params, n_jobs=-1, random_state=RANDOM_STATE)
    rf_clf_model.fit(X_train_val, y_clf_train_val)

    xgb_clf_model = XGBClassifier(
        **xgb_clf_params,
        objective="binary:logistic",
        eval_metric="logloss",
        tree_method="hist",
        device="cpu",
        n_jobs=-1,
        random_state=RANDOM_STATE,
    )
    xgb_clf_model.fit(X_train_val, y_clf_train_val)

    # 3. Evaluate on untouched 2024–2025 holdout test set
    temp_persist_pred = splits.test["temp_mean_c"].to_numpy(dtype=float)
    temp_roll7_pred = splits.test["temp_mean_roll7"].to_numpy(dtype=float)
    rf_temp_test_pred = rf_temp_model.predict(X_test)
    xgb_temp_test_pred = xgb_temp_model.predict(X_test)

    rain_persist_pred = splits.test["precip_sum_mm"].to_numpy(dtype=float)
    rain_mean_pred = np.full_like(y_rain_test, float(np.mean(y_rain_train_val)))
    rain_zero_pred = np.zeros_like(y_rain_test)
    rf_rain_test_pred = np.clip(rf_rain_model.predict(X_test), 0.0, None)
    xgb_rain_test_pred = np.clip(xgb_rain_model.predict(X_test), 0.0, None)

    clf_persist_prob = (splits.test["precip_sum_mm"].to_numpy(dtype=float) >= 1.0).astype(float)
    clf_zero_prob = np.zeros_like(y_clf_test, dtype=float)
    rf_clf_test_prob = rf_clf_model.predict_proba(X_test)[:, 1]
    xgb_clf_test_prob = xgb_clf_model.predict_proba(X_test)[:, 1]

    # Feature importances
    rf_temp_imp = extract_feature_importance(rf_temp_model, feature_list)
    xgb_temp_imp = extract_feature_importance(xgb_temp_model, feature_list)
    rf_rain_imp = extract_feature_importance(rf_rain_model, feature_list)
    xgb_rain_imp = extract_feature_importance(xgb_rain_model, feature_list)
    rf_clf_imp = extract_feature_importance(rf_clf_model, feature_list)
    xgb_clf_imp = extract_feature_importance(xgb_clf_model, feature_list)

    temp_eval_df = pd.DataFrame(
        {
            "target_date": splits.test["target_date"],
            "actual": np.round(y_temp_test, 3),
            "persistence": np.round(temp_persist_pred, 3),
            "rf_pred": np.round(rf_temp_test_pred, 3),
            "xgb_pred": np.round(xgb_temp_test_pred, 3),
        }
    )
    rain_eval_df = pd.DataFrame(
        {
            "target_date": splits.test["target_date"],
            "actual_mm": np.round(y_rain_test, 3),
            "rf_pred_mm": np.round(rf_rain_test_pred, 3),
            "xgb_pred_mm": np.round(xgb_rain_test_pred, 3),
            "actual_rain_flag": y_clf_test,
            "rf_rain_prob": np.round(rf_clf_test_prob, 4),
            "xgb_rain_prob": np.round(xgb_clf_test_prob, 4),
        }
    )

    plot_paths: list[str] = []
    if generate_plots:
        plot_paths = generate_evaluation_plots(
            reports_dir=reports_dir,
            temp_df=temp_eval_df,
            rain_df=rain_eval_df,
            rf_temp_importance=rf_temp_imp,
            xgb_temp_importance=xgb_temp_imp,
        )

    # 4. Serialize models, preprocessing config, and report locally
    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(rf_temp_model, models_dir / "temp_rf.joblib")
    joblib.dump(xgb_temp_model, models_dir / "temp_xgb.joblib")
    joblib.dump(rf_rain_model, models_dir / "rain_reg_rf.joblib")
    joblib.dump(xgb_rain_model, models_dir / "rain_reg_xgb.joblib")
    joblib.dump(rf_clf_model, models_dir / "rain_clf_rf.joblib")
    joblib.dump(xgb_clf_model, models_dir / "rain_clf_xgb.joblib")

    preprocessing_config = {
        "schema_version": "1.0.0",
        "location_name": DEFAULT_LOCATION_NAME,
        "latitude": DEFAULT_LATITUDE,
        "longitude": DEFAULT_LONGITUDE,
        "feature_columns": feature_list,
        "feature_count": len(feature_list),
        "targets": {
            "temperature": TARGET_TEMP_COLUMN,
            "rainfall_mm": TARGET_PRECIP_COLUMN,
            "rain_occurrence_ge_1mm": TARGET_RAIN_FLAG_COLUMN,
        },
        "chronological_splits": {
            "train": {
                "start": splits.train["observation_date"].min(),
                "end": TRAIN_END_DATE,
                "rows": len(splits.train),
            },
            "validation": {
                "start": VALIDATION_START_DATE,
                "end": VALIDATION_END_DATE,
                "rows": len(splits.validation),
            },
            "test": {
                "start": TEST_START_DATE,
                "end": splits.test["observation_date"].max(),
                "rows": len(splits.test),
            },
        },
        "classification_thresholds": {
            "rain_clf_rf": rf_clf_threshold,
            "rain_clf_xgb": xgb_clf_threshold,
        },
    }
    (models_dir / "preprocessing_config.json").write_text(
        json.dumps(preprocessing_config, indent=2), encoding="utf-8"
    )

    evaluation_report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "training_environment": {
            "hardware": "CPU-only (no CUDA)",
            "xgboost_tree_method": "hist",
            "xgboost_device": "cpu",
            "random_state": RANDOM_STATE,
        },
        "dataset": {
            "csv_path": str(dataset_csv),
            "supervised_rows": len(feature_df),
            "train_rows": len(splits.train),
            "validation_rows": len(splits.validation),
            "train_plus_val_rows": len(train_val_df),
            "test_rows": len(splits.test),
        },
        "validation_tuning": {
            "temperature": {
                "random_forest": {"best_params": rf_temp_params, "metrics": rf_temp_val_metrics},
                "xgboost": {"best_params": xgb_temp_params, "metrics": xgb_temp_val_metrics},
            },
            "rainfall_regression": {
                "random_forest": {"best_params": rf_rain_params, "metrics": rf_rain_val_metrics},
                "xgboost": {"best_params": xgb_rain_params, "metrics": xgb_rain_val_metrics},
            },
            "rainfall_occurrence": {
                "random_forest": {"best_params": rf_clf_params, "metrics": rf_clf_val_metrics},
                "xgboost": {"best_params": xgb_clf_params, "metrics": xgb_clf_val_metrics},
            },
        },
        "holdout_test_metrics": {
            "temperature": {
                "persistence_baseline": compute_regression_metrics(y_temp_test, temp_persist_pred),
                "rolling_7d_baseline": compute_regression_metrics(y_temp_test, temp_roll7_pred),
                "random_forest": compute_regression_metrics(y_temp_test, rf_temp_test_pred),
                "xgboost": compute_regression_metrics(y_temp_test, xgb_temp_test_pred),
            },
            "rainfall_regression": {
                "zero_rain_baseline": compute_regression_metrics(y_rain_test, rain_zero_pred),
                "train_mean_baseline": compute_regression_metrics(y_rain_test, rain_mean_pred),
                "persistence_baseline": compute_regression_metrics(y_rain_test, rain_persist_pred),
                "random_forest": compute_regression_metrics(y_rain_test, rf_rain_test_pred),
                "xgboost": compute_regression_metrics(y_rain_test, xgb_rain_test_pred),
            },
            "rainfall_occurrence_ge_1mm": {
                "no_rain_majority_baseline": compute_classification_metrics(y_clf_test, clf_zero_prob, threshold=0.5),
                "persistence_baseline": compute_classification_metrics(y_clf_test, clf_persist_prob, threshold=0.5),
                "random_forest": compute_classification_metrics(y_clf_test, rf_clf_test_prob, threshold=rf_clf_threshold),
                "xgboost": compute_classification_metrics(y_clf_test, xgb_clf_test_prob, threshold=xgb_clf_threshold),
            },
        },
        "feature_importance": {
            "temp_rf": rf_temp_imp,
            "temp_xgb": xgb_temp_imp,
            "rain_reg_rf": rf_rain_imp,
            "rain_reg_xgb": xgb_rain_imp,
            "rain_clf_rf": rf_clf_imp,
            "rain_clf_xgb": xgb_clf_imp,
        },
        "holdout_series_preview": {
            "temperature": temp_eval_df.to_dict(orient="records"),
            "rainfall": rain_eval_df.to_dict(orient="records"),
        },
        "plots": plot_paths,
        "limitations": [
            "Models are trained specifically on Chennai, India (ERA5 0.25-degree grid, 2015-2025); accuracy on distinct climate regimes is unverified without city-specific calibration.",
            "Daily convective tropical rainfall exhibits extreme right-skew (0 to 208.4 mm) and weak persistence, so point rainfall regression R2 is inherently low compared to temperature.",
            "Rain occurrence probability (>= 1.0 mm) provides stronger practical signal than exact millimeter accumulation forecasts.",
            "Next-day predictions rely on recent daily weather windows; Open-Meteo ERA5 archive lags 2-5 days, so live API inference must align with Forecast/Recent daily fields.",
        ],
    }

    (models_dir / "evaluation_report.json").write_text(
        json.dumps(evaluation_report, indent=2), encoding="utf-8"
    )
    return evaluation_report


if __name__ == "__main__":
    report = run_training_pipeline()
    print("=== Holdout Test Metrics (2024-2025, CPU-only) ===")
    print(json.dumps(report["holdout_test_metrics"], indent=2))
    print("\n=== Validation Tuning Summary ===")
    print(json.dumps(report["validation_tuning"], indent=2))
    print("\n=== Top Temperature Feature Importances ===")
    print("RF:", report["feature_importance"]["temp_rf"][:5])
    print("XGB:", report["feature_importance"]["temp_xgb"][:5])
    print("\nSaved plots:", report["plots"])
