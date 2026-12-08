"""SQLAlchemy engine, session management, and database initialization."""

from collections.abc import Generator

from sqlalchemy import Engine, create_engine, event, text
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


normalized_database_url = normalize_database_url(settings.DATABASE_URL)
is_sqlite = normalized_database_url.startswith("sqlite")

connect_args = (
    {"check_same_thread": False}
    if is_sqlite
    else {"prepare_threshold": None}
)

engine_kwargs = {
    "connect_args": connect_args,
    "pool_pre_ping": True,
}
if not is_sqlite:
    engine_kwargs["pool_recycle"] = 300

engine = create_engine(normalized_database_url, **engine_kwargs)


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

    Base.metadata.create_all(bind=target_engine)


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
