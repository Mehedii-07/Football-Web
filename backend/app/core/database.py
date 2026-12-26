from contextlib import contextmanager
from typing import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session
from app.core.config import normalize_database_url, settings


def _build_engine(override_url: str | None = None):
    url = normalize_database_url(override_url) if override_url else settings.normalized_database_url
    if url.startswith("sqlite"):
        eng = create_engine(
            url,
            connect_args={"check_same_thread": False},
            pool_pre_ping=True,
            future=True,
        )

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.close()

        return eng

    # PostgreSQL / Neon Serverless production pooling (prepare_threshold=None is safe for Neon -pooler PgBouncer)
    return create_engine(
        url,
        connect_args={"prepare_threshold": None, "connect_timeout": 15},
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        pool_recycle=300,
        pool_timeout=30,
        future=True,
    )


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False, class_=Session)


def rebind_database(raw_url: str):
    """Switches the live SQLAlchemy engine & SessionLocal to a newly configured PostgreSQL/Neon URL."""
    global engine
    clean_url = normalize_database_url(raw_url)
    settings.DATABASE_URL = clean_url
    old_engine = engine
    engine = _build_engine(clean_url)
    SessionLocal.configure(bind=engine)
    try:
        old_engine.dispose()
    except Exception:
        pass
    return engine


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def db_session() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
