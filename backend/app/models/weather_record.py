"""SQLAlchemy 2.0 ORM model for persisted weather queries and snapshots."""

from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import CheckConstraint, DDL, Date, DateTime, Float, Integer, JSON, String, Text, event, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def utc_now() -> datetime:
    """Return the current timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class WeatherRecord(Base):
    """Persisted weather query record with validated coordinates, dates, and snapshot."""

    __tablename__ = "weather_records"
    __table_args__ = (
        CheckConstraint("latitude >= -90.0 AND latitude <= 90.0", name="ck_weather_latitude_range"),
        CheckConstraint("longitude >= -180.0 AND longitude <= 180.0", name="ck_weather_longitude_range"),
        CheckConstraint(
            "query_type IN ('current', 'forecast', 'historical')",
            name="ck_weather_query_type",
        ),
        CheckConstraint(
            "start_date IS NULL OR end_date IS NULL OR start_date <= end_date",
            name="ck_weather_date_order",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    location_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    resolved_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    country: Mapped[str | None] = mapped_column(String(120), nullable=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    query_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    weather_snapshot_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=func.now(),
    )

    def __repr__(self) -> str:
        return (
            f"WeatherRecord(id={self.id!r}, location_name={self.location_name!r}, "
            f"query_type={self.query_type!r})"
        )


# New PostgreSQL tables are private to the backend's owner role by default.
# Supabase can expose public-schema tables through its Data API.
event.listen(
    WeatherRecord.__table__,
    "after_create",
    DDL("ALTER TABLE %(fullname)s ENABLE ROW LEVEL SECURITY").execute_if(dialect="postgresql"),
)
