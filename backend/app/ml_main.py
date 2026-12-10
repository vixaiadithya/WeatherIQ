"""Dedicated FastAPI entrypoint for WeatherIQ ML inference (no database/Supabase initialization)."""

from __future__ import annotations

import os

# Enforce single-threaded CPU math/OpenMP before importing any numeric or ML libraries.
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "1")
os.environ.setdefault("XGBOOST_NUM_THREADS", "1")
os.environ.setdefault("LOKY_MAX_CPU_COUNT", "1")

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.ml.predict import (
    MLRuntimeUnavailableError,
    get_ml_status,
    load_lightweight_report_summary,
    load_preprocessing_config,
)
from app.ml.router import router as ml_router


@asynccontextmanager
async def ml_lifespan(_app: FastAPI):
    """Warm only tiny JSON configs at startup; defer heavy .joblib models until requested."""
    try:
        load_preprocessing_config()
        load_lightweight_report_summary()
    except MLRuntimeUnavailableError:
        pass
    yield


def create_ml_app() -> FastAPI:
    """Create the standalone WeatherIQ ML Inference FastAPI application."""
    settings = get_settings()

    app = FastAPI(
        title=f"{settings.APP_NAME} (ML Inference)",
        description=(
            "Dedicated CPU-only ML inference service for Chennai next-day temperature "
            "and rain-occurrence estimation (XGBoost & Random Forest on ERA5 2015–2025)."
        ),
        version=settings.APP_VERSION,
        debug=settings.DEBUG,
        lifespan=ml_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_origin_regex=settings.BACKEND_CORS_ORIGIN_REGEX,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )

    register_exception_handlers(app)
    app.include_router(ml_router, prefix=settings.API_V1_PREFIX)

    def _build_health_payload() -> tuple[int, dict[str, Any]]:
        ml_status = get_ml_status()
        healthy = ml_status.service_status == "ready"
        code = status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE
        return code, {
            "status": "ok" if healthy else ml_status.service_status,
            "service": "WeatherIQ ML Inference API",
            "version": settings.APP_VERSION,
            "environment": settings.ENVIRONMENT,
            "models_loaded": ml_status.models_loaded_in_memory,
            "inference_runtime_available": ml_status.inference_runtime_available,
            "model_load_time_ms": ml_status.model_load_time_ms,
            "trained_location": ml_status.trained_location,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, str]:
        return {
            "service": "WeatherIQ ML Inference API",
            "docs": "/docs",
            "health": f"{settings.API_V1_PREFIX}/health",
            "ml_status": f"{settings.API_V1_PREFIX}/ml/status",
        }

    @app.get("/health", include_in_schema=False)
    def root_health() -> JSONResponse:
        code, payload = _build_health_payload()
        return JSONResponse(status_code=code, content=payload)

    @app.get(f"{settings.API_V1_PREFIX}/health", tags=["Health"], summary="ML service health check")
    def api_health() -> JSONResponse:
        code, payload = _build_health_payload()
        return JSONResponse(status_code=code, content=payload)

    return app


app = create_ml_app()
