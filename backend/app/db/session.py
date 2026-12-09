"""SQLAlchemy engine, session management, and database initialization."""

from collections.abc import Generator

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.db.base import Base

settings = get_settings()


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs for SQLAlchemy + psycopg while preserving SQLite URLs."""
    cleaned = database_url.strip()
    if cleaned.startswith("postgres://"):
        return f"postgresql+psycopg://{cleaned.removeprefix('postgres://')}"
    if cleaned.startswith("postgresql://"):
        return f"postgresql+psycopg://{cleaned.removeprefix('postgresql://')}"
    return cleaned


def build_engine(database_url: str) -> Engine:
    """Configure pooled psycopg connections and preserve local SQLite behavior."""
    try:
        url = make_url(normalize_database_url(database_url))
        if url.get_backend_name() == "sqlite":
            return create_engine(
                url, connect_args={"check_same_thread": False}, pool_pre_ping=True
            )

        if url.drivername != "postgresql+psycopg":
            raise ValueError

        if (url.host or "").lower().endswith((".pooler.supabase.com", ".supabase.co")):
            sslmode = url.query.get("sslmode", "require")
            if sslmode not in ("require", "verify-ca", "verify-full"):
                raise ValueError
            url = url.update_query_dict({"sslmode": sslmode})

        if "connect_timeout" not in url.query:
            url = url.update_query_dict({"connect_timeout": "5"})

        return create_engine(
            url,
            connect_args={"prepare_threshold": None},
            pool_pre_ping=True,
            pool_recycle=300,
            pool_size=3,
            max_overflow=2,
            pool_timeout=10,
            hide_parameters=True,
        )
    except (SQLAlchemyError, TypeError, ValueError):
        raise RuntimeError(
            "Invalid DATABASE_URL. Check the backend database configuration and SSL mode."
        ) from None


engine = build_engine(settings.DATABASE_URL)


@event.listens_for(Engine, "connect")
def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
    """Enable SQLite foreign key constraints when using the sqlite3 driver."""
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db(target_engine: Engine = engine) -> None:
    """Register ORM models and create missing database tables."""
    import app.models  # noqa: F401  # Ensure all ORM models are registered on Base.metadata

    with target_engine.begin() as connection:
        if connection.dialect.name == "postgresql":
            # Serialize concurrent WeatherIQ startups before checking for missing tables.
            connection.execute(text("SELECT pg_advisory_xact_lock(832104756238971)"))
        Base.metadata.create_all(bind=connection)


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy session and guarantee cleanup after the request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_db_connection() -> bool:
    """Execute a lightweight query to verify database reachability."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError:
        return False
