"""Re-export ML router into the main WeatherIQ API package."""

from app.ml.router import router

__all__ = ["router"]
