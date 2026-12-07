"""Schemas for service health checks."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Response payload returned by the health check endpoint."""

    status: Literal["ok", "degraded"]
    app_name: str
    version: str
    environment: str
    database: Literal["connected", "disconnected"]
    timestamp: datetime
