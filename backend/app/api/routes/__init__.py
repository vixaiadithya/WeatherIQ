"""API route modules."""

from fastapi import APIRouter

from app.api.routes.health import router as health_router
from app.api.routes.ml import router as ml_router
from app.api.routes.records import router as records_router
from app.api.routes.weather import router as weather_router

api_router = APIRouter()
api_router.include_router(health_router, tags=["Health"])
api_router.include_router(weather_router, tags=["Weather"])
api_router.include_router(records_router, tags=["Records"])
api_router.include_router(ml_router, tags=["ML Predictions"])
