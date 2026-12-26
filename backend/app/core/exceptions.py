"""Structured application exceptions and FastAPI exception handlers."""

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from typing import Any

try:
    from sqlalchemy.exc import DBAPIError, InterfaceError, OperationalError, SQLAlchemyError
    from sqlalchemy.exc import TimeoutError as DatabasePoolTimeout
except ImportError:  # Standalone ML inference runtime intentionally omits SQLAlchemy.
    DBAPIError = InterfaceError = OperationalError = SQLAlchemyError = DatabasePoolTimeout = None  # type: ignore[assignment,misc]


class AppError(Exception):
    """Base domain exception with HTTP status code and machine-readable code."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        code: str = "app_error",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class ValidationDomainError(AppError):
    """Raised when domain-level input validation fails."""

    def __init__(self, message: str, *, code: str = "validation_error") -> None:
        super().__init__(
            message,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code=code,
        )


class LocationNotFoundError(AppError):
    """Raised when geocoding finds no matching locations."""

    def __init__(self, message: str) -> None:
        super().__init__(
            message,
            status_code=status.HTTP_404_NOT_FOUND,
            code="location_not_found",
        )


class DataUnavailableError(AppError):
    """Raised when upstream weather data is unavailable for the requested scope."""

    def __init__(self, message: str, *, code: str = "data_unavailable") -> None:
        super().__init__(
            message,
            status_code=status.HTTP_404_NOT_FOUND,
            code=code,
        )


class RecordNotFoundError(AppError):
    """Raised when a requested saved weather record does not exist."""

    def __init__(self, message: str) -> None:
        super().__init__(
            message,
            status_code=status.HTTP_404_NOT_FOUND,
            code="record_not_found",
        )


class LocationConsentError(AppError):
    """Raised when attempting to persist a precise device location without consent."""

    def __init__(
        self,
        message: str = "Explicit user consent is required before saving a precise device location.",
    ) -> None:
        super().__init__(
            message,
            status_code=status.HTTP_403_FORBIDDEN,
            code="location_consent_required",
        )


class DatabaseOperationError(AppError):
    """Raised when a database persistence operation fails."""

    def __init__(
        self,
        message: str = "A database error occurred while processing the weather record.",
        *,
        cause: Any = None,
    ) -> None:
        if SQLAlchemyError is not None and (
            isinstance(cause, (OperationalError, InterfaceError, DatabasePoolTimeout))
            or (isinstance(cause, DBAPIError) and cause.connection_invalidated)
        ):
            super().__init__(
                "The WeatherIQ database is temporarily unavailable. Try again shortly.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                code="database_unavailable",
            )
            return

        super().__init__(
            message,
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="database_error",
        )


class RateLimitError(AppError):
    """Raised when the upstream weather API rate-limits requests."""

    def __init__(self, message: str) -> None:
        super().__init__(
            message,
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="upstream_rate_limited",
        )


class UpstreamTimeoutError(AppError):
    """Raised when an upstream weather API call times out."""

    def __init__(self, message: str) -> None:
        super().__init__(
            message,
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            code="upstream_timeout",
        )


class UpstreamServiceError(AppError):
    """Raised when the upstream weather API fails or returns an invalid payload."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = status.HTTP_502_BAD_GATEWAY,
        code: str = "upstream_service_error",
    ) -> None:
        super().__init__(
            message,
            status_code=status_code,
            code=code,
        )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach global exception handlers to the FastAPI application."""

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code},
        )

    if SQLAlchemyError is not None:

        @app.exception_handler(SQLAlchemyError)
        async def handle_database_error(request: Request, exc: Any) -> JSONResponse:
            return await handle_app_error(request, DatabaseOperationError(cause=exc))

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "detail": "Validation failed for the provided input.",
                "code": "validation_error",
                "errors": jsonable_encoder(exc.errors()),
            },
        )
