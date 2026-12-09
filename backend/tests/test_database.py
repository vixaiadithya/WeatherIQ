"""Database initialization and ORM persistence tests for WeatherRecord."""

from datetime import date, timedelta
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import build_engine, init_db, normalize_database_url
from app.models.weather_record import WeatherRecord
from app.schemas.weather_record import QueryType, WeatherRecordCreate, WeatherRecordResponse


@pytest.fixture()
def db_session(tmp_path: Path) -> Session:
    """Create an isolated SQLite database and yield a SQLAlchemy session."""
    db_file = tmp_path / "test_weatheriq.db"
    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    init_db(target_engine=test_engine)
    testing_session_local = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()
        test_engine.dispose()


def test_database_initializes_weather_records_table(tmp_path: Path) -> None:
    """Verify init_db creates the weather_records table with all expected columns."""
    db_file = tmp_path / "schema_check.db"
    test_engine = create_engine(f"sqlite:///{db_file}")
    try:
        init_db(target_engine=test_engine)
        inspector = inspect(test_engine)

        assert "weather_records" in inspector.get_table_names()
        columns = {col["name"] for col in inspector.get_columns("weather_records")}
        expected_columns = {
            "id",
            "location_name",
            "resolved_name",
            "country",
            "latitude",
            "longitude",
            "start_date",
            "end_date",
            "query_type",
            "weather_snapshot_json",
            "notes",
            "created_at",
            "updated_at",
        }
        assert expected_columns.issubset(columns)
    finally:
        test_engine.dispose()


def test_create_and_retrieve_weather_record(db_session: Session) -> None:
    """Verify WeatherRecord creation, retrieval, update, and response serialization."""
    today = date.today()
    payload = WeatherRecordCreate(
        location_name="London",
        resolved_name="London, Greater London",
        country="United Kingdom",
        latitude=51.5074,
        longitude=-0.1278,
        start_date=today - timedelta(days=7),
        end_date=today - timedelta(days=1),
        query_type=QueryType.HISTORICAL,
        weather_snapshot_json=None,
        notes="Baseline historical query record",
    )

    record = WeatherRecord(**payload.model_dump())
    db_session.add(record)
    db_session.commit()
    db_session.refresh(record)

    assert record.id is not None
    assert record.created_at is not None
    assert record.updated_at is not None

    fetched = db_session.scalar(
        select(WeatherRecord).where(WeatherRecord.id == record.id)
    )
    assert fetched is not None
    assert fetched.location_name == "London"
    assert fetched.resolved_name == "London, Greater London"
    assert fetched.country == "United Kingdom"
    assert fetched.latitude == pytest.approx(51.5074)
    assert fetched.longitude == pytest.approx(-0.1278)
    assert fetched.query_type == "historical"
    assert fetched.notes == "Baseline historical query record"

    serialized = WeatherRecordResponse.model_validate(fetched)
    assert serialized.id == record.id
    assert serialized.query_type == QueryType.HISTORICAL


def test_database_check_constraints_enforce_valid_ranges(db_session: Session) -> None:
    """Verify SQLite check constraints reject invalid coordinates or query types."""
    invalid_record = WeatherRecord(
        location_name="Invalid Coord",
        latitude=120.0,
        longitude=0.0,
        query_type="current",
    )
    db_session.add(invalid_record)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    invalid_type_record = WeatherRecord(
        location_name="Invalid Type",
        latitude=10.0,
        longitude=20.0,
        query_type="monthly",
    )
    db_session.add(invalid_type_record)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_normalize_database_url_supports_postgres_and_sqlite() -> None:
    """Verify Neon/Supabase PostgreSQL URLs normalize to psycopg while SQLite stays intact."""
    assert (
        normalize_database_url("postgres://user:pass@host:5432/db?sslmode=require")
        == "postgresql+psycopg://user:pass@host:5432/db?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require")
        == "postgresql+psycopg://user:pass@ep-demo.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pass@host/db")
        == "postgresql+psycopg://user:pass@host/db"
    )
    assert normalize_database_url("sqlite:///./weatheriq.db") == "sqlite:///./weatheriq.db"


def test_create_engine_accepts_normalized_psycopg_url() -> None:
    """Verify psycopg driver loads cleanly into SQLAlchemy for PostgreSQL URLs."""
    pg_url = normalize_database_url("postgresql://user:pass@localhost:5432/weatheriq")
    pg_engine = create_engine(
        pg_url,
        connect_args={"prepare_threshold": None},
        pool_pre_ping=True,
    )
    try:
        assert pg_engine.dialect.name == "postgresql"
        assert pg_engine.dialect.driver == "psycopg"
    finally:
        pg_engine.dispose()


def test_supabase_pooler_engine_requires_ssl_without_leaking_configuration() -> None:
    pooler_url = "postgresql://user:placeholder@aws-0-example.pooler.supabase.com:5432/postgres"
    pooler_engine = build_engine(pooler_url)
    try:
        assert pooler_engine.dialect.driver == "psycopg"
        assert pooler_engine.url.query["sslmode"] == "require"
        assert pooler_engine.pool.size() == 3
    finally:
        pooler_engine.dispose()

    with pytest.raises(RuntimeError, match="Invalid DATABASE_URL") as error:
        build_engine(f"{pooler_url}?sslmode=disable")
    assert "placeholder" not in str(error.value)
