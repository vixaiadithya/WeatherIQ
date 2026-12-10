"""Model evaluation metrics, feature importance extraction, and plotting helpers."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402


def compute_regression_metrics(
    y_true: np.ndarray | pd.Series,
    y_pred: np.ndarray | pd.Series,
) -> dict[str, float]:
    """Compute MAE, RMSE, and R2 for regression predictions."""
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)
    return {
        "mae": round(float(mean_absolute_error(y_t, y_p)), 4),
        "rmse": round(float(root_mean_squared_error(y_t, y_p)), 4),
        "r2": round(float(r2_score(y_t, y_p)), 4),
    }


def compute_classification_metrics(
    y_true: np.ndarray | pd.Series,
    y_prob: np.ndarray | pd.Series,
    *,
    threshold: float = 0.5,
) -> dict[str, float]:
    """Compute precision, recall, F1, accuracy, and ROC-AUC for binary rain occurrence."""
    y_t = np.asarray(y_true, dtype=int)
    y_score = np.asarray(y_prob, dtype=float)
    y_hat = (y_score >= threshold).astype(int)

    roc_auc: float | None = None
    if len(np.unique(y_t)) > 1:
        roc_auc = round(float(roc_auc_score(y_t, y_score)), 4)

    return {
        "threshold": round(float(threshold), 3),
        "precision": round(float(precision_score(y_t, y_hat, zero_division=0)), 4),
        "recall": round(float(recall_score(y_t, y_hat, zero_division=0)), 4),
        "f1": round(float(f1_score(y_t, y_hat, zero_division=0)), 4),
        "accuracy": round(float(accuracy_score(y_t, y_hat)), 4),
        "roc_auc": roc_auc if roc_auc is not None else 0.0,
        "actual_positive_rate": round(float(y_t.mean()), 4),
        "predicted_positive_rate": round(float(y_hat.mean()), 4),
    }


def find_optimal_f1_threshold(
    y_true: np.ndarray | pd.Series,
    y_prob: np.ndarray | pd.Series,
) -> float:
    """Select the probability threshold maximizing F1 on validation predictions only."""
    y_t = np.asarray(y_true, dtype=int)
    y_score = np.asarray(y_prob, dtype=float)
    best_threshold = 0.5
    best_f1 = -1.0
    for candidate in np.linspace(0.25, 0.75, 21):
        score = f1_score(y_t, (y_score >= candidate).astype(int), zero_division=0)
        if score > best_f1:
            best_f1 = float(score)
            best_threshold = float(candidate)
    return round(best_threshold, 3)


def extract_feature_importance(
    model: Any,
    feature_names: tuple[str, ...] | list[str],
    *,
    top_n: int = 12,
) -> list[dict[str, Any]]:
    """Extract sorted feature importances from tree-based scikit-learn or XGBoost models."""
    importances = getattr(model, "feature_importances_", None)
    if importances is None:
        return []
    pairs = sorted(
        zip(feature_names, [float(v) for v in importances], strict=True),
        key=lambda item: item[1],
        reverse=True,
    )
    return [
        {"feature": name, "importance": round(val, 5)}
        for name, val in pairs[:top_n]
    ]


def generate_evaluation_plots(
    *,
    reports_dir: Path,
    temp_df: pd.DataFrame,
    rain_df: pd.DataFrame,
    rf_temp_importance: list[dict[str, Any]],
    xgb_temp_importance: list[dict[str, Any]],
) -> list[str]:
    """Generate actual-vs-predicted and feature-importance PNG charts locally."""
    reports_dir.mkdir(parents=True, exist_ok=True)
    generated_files: list[str] = []

    dates_temp = pd.to_datetime(temp_df["target_date"])
    dates_rain = pd.to_datetime(rain_df["target_date"])

    # 1. Temperature Actual vs Predicted (Time Series + Parity Scatter)
    fig, axes = plt.subplots(1, 2, figsize=(14, 5), gridspec_kw={"width_ratios": [2.1, 1.0]})
    axes[0].plot(dates_temp, temp_df["actual"], label="Actual (ERA5)", color="#0f172a", linewidth=1.35)
    axes[0].plot(dates_temp, temp_df["rf_pred"], label="Random Forest", color="#0284c7", linewidth=1.1, alpha=0.88)
    axes[0].plot(dates_temp, temp_df["xgb_pred"], label="XGBoost", color="#f59e0b", linewidth=1.1, alpha=0.88)
    axes[0].set_title("Chennai Holdout (2024–2025): Next-Day Mean Temp (°C)")
    axes[0].set_xlabel("Target Date")
    axes[0].set_ylabel("Temperature (°C)")
    axes[0].grid(True, alpha=0.25)
    axes[0].legend(frameon=False)

    min_t = float(min(temp_df["actual"].min(), temp_df["rf_pred"].min(), temp_df["xgb_pred"].min())) - 0.5
    max_t = float(max(temp_df["actual"].max(), temp_df["rf_pred"].max(), temp_df["xgb_pred"].max())) + 0.5
    axes[1].scatter(temp_df["actual"], temp_df["rf_pred"], s=10, alpha=0.45, color="#0284c7", label="Random Forest")
    axes[1].scatter(temp_df["actual"], temp_df["xgb_pred"], s=10, alpha=0.45, color="#f59e0b", label="XGBoost")
    axes[1].plot([min_t, max_t], [min_t, max_t], "--", color="#475569", linewidth=1.1, label="Ideal y = x")
    axes[1].set_title("Predicted vs Actual Parity")
    axes[1].set_xlabel("Actual Mean Temp (°C)")
    axes[1].set_ylabel("Predicted Mean Temp (°C)")
    axes[1].grid(True, alpha=0.25)
    axes[1].legend(frameon=False)

    fig.tight_layout()
    temp_plot_path = reports_dir / "temp_actual_vs_predicted.png"
    fig.savefig(temp_plot_path, dpi=150)
    plt.close(fig)
    generated_files.append(str(temp_plot_path))

    # 2. Rainfall Actual vs Predicted (Regression + Rain Occurrence Probability)
    fig, axes = plt.subplots(2, 1, figsize=(13, 7), sharex=True)
    axes[0].plot(dates_rain, rain_df["actual_mm"], label="Actual Precip (mm)", color="#0f172a", linewidth=1.15)
    axes[0].plot(dates_rain, rain_df["rf_pred_mm"], label="Random Forest (mm)", color="#0284c7", linewidth=1.0, alpha=0.85)
    axes[0].plot(dates_rain, rain_df["xgb_pred_mm"], label="XGBoost (mm)", color="#10b981", linewidth=1.0, alpha=0.85)
    axes[0].set_title("Chennai Holdout (2024–2025): Next-Day Rainfall Regression (mm)")
    axes[0].set_ylabel("Precipitation (mm)")
    axes[0].grid(True, alpha=0.25)
    axes[0].legend(frameon=False)

    axes[1].plot(dates_rain, rain_df["xgb_rain_prob"], label="XGBoost P(rain >= 1 mm)", color="#8b5cf6", linewidth=1.0)
    axes[1].plot(dates_rain, rain_df["rf_rain_prob"], label="Random Forest P(rain >= 1 mm)", color="#06b6d4", linewidth=1.0, alpha=0.8)
    axes[1].scatter(
        dates_rain[rain_df["actual_rain_flag"] == 1],
        np.ones(int((rain_df["actual_rain_flag"] == 1).sum())),
        s=10,
        color="#f59e0b",
        alpha=0.6,
        label="Actual Rain >= 1 mm",
    )
    axes[1].set_title("Next-Day Rain Occurrence Probability (>= 1.0 mm)")
    axes[1].set_xlabel("Target Date")
    axes[1].set_ylabel("Probability")
    axes[1].grid(True, alpha=0.25)
    axes[1].legend(frameon=False)

    fig.tight_layout()
    rain_plot_path = reports_dir / "rain_actual_vs_predicted.png"
    fig.savefig(rain_plot_path, dpi=150)
    plt.close(fig)
    generated_files.append(str(rain_plot_path))

    # 3. Top Feature Importances (Temperature RF vs XGBoost)
    fig, axes = plt.subplots(1, 2, figsize=(13, 5))
    for ax, imp_list, title, color in (
        (axes[0], rf_temp_importance[:10], "Random Forest Top 10 Features (Temp)", "#0284c7"),
        (axes[1], xgb_temp_importance[:10], "XGBoost Top 10 Features (Temp)", "#f59e0b"),
    ):
        names = [item["feature"] for item in reversed(imp_list)]
        vals = [item["importance"] for item in reversed(imp_list)]
        ax.barh(names, vals, color=color, alpha=0.9)
        ax.set_title(title)
        ax.set_xlabel("Importance")
        ax.grid(True, axis="x", alpha=0.25)

    fig.tight_layout()
    imp_plot_path = reports_dir / "feature_importance.png"
    fig.savefig(imp_plot_path, dpi=150)
    plt.close(fig)
    generated_files.append(str(imp_plot_path))

    return generated_files
