from contextlib import asynccontextmanager
import logging
from urllib.parse import urlparse
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, get_db
from app.models import MediaAsset, Player, PlayerCard  # noqa: F401
from app.routers import auctions, auth, dashboard, matches, notifications_reports, players, teams, tournaments, voice
from app.services.card_generator import generate_player_card
from app.services.media_store import load_media_bytes
from app.services.seed import ensure_primary_admin, ensure_roles_and_permissions, seed_demo_data
from app.services.standings import recalculate_standings

logger = logging.getLogger("bd_united_arena")


def _ensure_schema_columns() -> None:
    """Idempotently creates missing tables and adds newly introduced columns on existing databases."""
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    if "players" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("players")}
        if "custom_card_url" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE players ADD COLUMN custom_card_url VARCHAR(500)"))


@asynccontextmanager
async def lifespan(_: FastAPI):
    _ = settings.uploads_dir, settings.cards_dir, settings.exports_dir
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        ensure_roles_and_permissions(db)
        if settings.AUTO_SEED_DEMO:
            try:
                seed_demo_data(db)
            except IntegrityError:
                db.rollback()
                logger.info("Seed already initialized by concurrent worker.")
            for p in db.query(Player).all():
                has_card = db.query(PlayerCard).filter(PlayerCard.player_id == p.id, PlayerCard.is_latest.is_(True)).first()
                if not has_card:
                    generate_player_card(db, p)
            db.commit()
            from app.models.tournament import Tournament
            for t in db.query(Tournament).all():
                recalculate_standings(db, t.id)
            db.commit()
        ensure_primary_admin(db)
    except Exception as exc:
        db.rollback()
        logger.exception("Startup initialization warning: %s", exc)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="BD United Arena — Complete Football Tournament Management, Live Auction & Player Card Studio API",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

settings.uploads_dir
settings.cards_dir
settings.exports_dir


@app.get("/storage/{folder}/{filename}")
def serve_storage_media(folder: str, filename: str, db: Session = Depends(get_db)):
    """Serves uploads/cards/exports from disk or seamlessly restores them from PostgreSQL `media_assets`."""
    if folder not in {"uploads", "cards", "exports"} or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid media path")
    loaded = load_media_bytes(db, f"{folder}/{filename}")
    if not loaded:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Media file not found")
    data, content_type = loaded
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=prefix)
app.include_router(dashboard.router, prefix=prefix)
app.include_router(tournaments.router, prefix=prefix)
app.include_router(players.router, prefix=prefix)
app.include_router(teams.router, prefix=prefix)
app.include_router(auctions.router, prefix=prefix)
app.include_router(matches.router, prefix=prefix)
app.include_router(notifications_reports.router, prefix=prefix)
app.include_router(voice.router, prefix=prefix)


@app.get("/health")
def health():
    db_dialect = engine.dialect.name
    is_pg = db_dialect == "postgresql"
    parsed = urlparse(settings.normalized_database_url)
    host_info = parsed.hostname or ("local-sqlite-file" if not is_pg else "postgresql")
    table_count = 0
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        table_count = len(inspect(engine).get_table_names())
    except Exception as exc:
        return {
            "status": "degraded",
            "service": "bd-united-arena-api",
            "database": db_dialect,
            "is_persistent_postgres": is_pg,
            "database_host": host_info,
            "error": str(exc),
        }
    return {
        "status": "healthy",
        "service": "bd-united-arena-api",
        "database": db_dialect,
        "is_persistent_postgres": is_pg,
        "database_host": host_info,
        "table_count": table_count,
        "persistence_warning": None if is_pg else "Running on SQLite fallback. Set DATABASE_URL in .env / Render env vars to persist in PostgreSQL / Neon.",
    }
