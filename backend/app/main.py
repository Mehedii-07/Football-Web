from contextlib import asynccontextmanager
import logging
import os
from urllib.parse import urlparse
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import BASE_DIR, POSTGRES_ENV_KEYS, normalize_database_url, settings
import app.core.database as app_db
from app.core.database import Base, get_db
from app.core.deps import ROLE_SUPER_ADMIN, require_roles
from app.models import MediaAsset, Player, PlayerCard  # noqa: F401
from app.models.auth_audit import User
from app.models.tournament import Team, Tournament
from app.routers import auctions, auth, dashboard, matches, notifications_reports, players, teams, tournaments, voice
from app.services.card_generator import generate_player_card
from app.services.media_store import load_media_bytes
from app.services.seed import ensure_primary_admin, ensure_roles_and_permissions, seed_demo_data
from app.services.standings import recalculate_standings

logger = logging.getLogger("bd_united_arena")


class NeonVerifyRequest(BaseModel):
    database_url: str


def _ensure_schema_columns(target_engine=None) -> None:
    """Idempotently creates missing tables and adds newly introduced columns on existing databases."""
    eng = target_engine or app_db.engine
    Base.metadata.create_all(bind=eng)
    inspector = inspect(eng)
    if "players" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("players")}
        if "custom_card_url" not in cols:
            with eng.begin() as conn:
                conn.execute(text("ALTER TABLE players ADD COLUMN custom_card_url VARCHAR(500)"))


def _persist_env_database_url(url: str) -> bool:
    """Writes DATABASE_URL to backend/.env so local/self-hosted restarts stay bound to PostgreSQL."""
    try:
        env_path = BASE_DIR / ".env"
        lines: list[str] = []
        if env_path.exists():
            lines = env_path.read_text(encoding="utf-8").splitlines()
        new_lines = [ln for ln in lines if not ln.strip().startswith("DATABASE_URL=")]
        new_lines.insert(0, f"DATABASE_URL={url}")
        env_path.write_text("\n".join(new_lines).strip() + "\n", encoding="utf-8")
        return True
    except Exception:
        return False


def _build_health_payload() -> dict:
    eng = app_db.engine
    db_dialect = eng.dialect.name
    is_pg = db_dialect == "postgresql"
    env_var_configured = any(bool((os.getenv(k) or "").strip()) for k in POSTGRES_ENV_KEYS)
    parsed = urlparse(settings.normalized_database_url)
    host_info = parsed.hostname or ("local-sqlite-file" if not is_pg else "postgresql")
    table_count = 0
    row_counts = {}
    try:
        with eng.connect() as conn:
            conn.execute(text("SELECT 1"))
        table_count = len(inspect(eng).get_table_names())
        db = app_db.SessionLocal()
        try:
            row_counts = {
                "tournaments": db.query(Tournament).count(),
                "teams": db.query(Team).count(),
                "players": db.query(Player).count(),
                "users": db.query(User).count(),
            }
        finally:
            db.close()
    except Exception as exc:
        return {
            "status": "degraded",
            "service": "bd-united-arena-api",
            "database": db_dialect,
            "is_persistent_postgres": is_pg,
            "env_var_configured": env_var_configured,
            "database_host": host_info,
            "error": str(exc),
        }
    return {
        "status": "healthy",
        "service": "bd-united-arena-api",
        "database": db_dialect,
        "is_persistent_postgres": is_pg,
        "env_var_configured": env_var_configured,
        "database_host": host_info,
        "table_count": table_count,
        "row_counts": row_counts,
        "persistence_warning": None if is_pg else "Running on temporary SQLite fallback. Set DATABASE_URL in Render Environment Variables to your Neon PostgreSQL URL.",
    }


@asynccontextmanager
async def lifespan(_: FastAPI):
    _ = settings.uploads_dir, settings.cards_dir, settings.exports_dir
    dialect = app_db.engine.dialect.name
    host = urlparse(settings.normalized_database_url).hostname or "local-sqlite"
    if dialect == "postgresql":
        logger.info("Connected to persistent PostgreSQL database at %s", host)
    else:
        logger.warning("Running on local SQLite fallback (%s). Set DATABASE_URL to Neon PostgreSQL in production.", host)

    _ensure_schema_columns(app_db.engine)
    db = app_db.SessionLocal()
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
    return _build_health_payload()


@app.get(f"{prefix}/system/status")
def system_status():
    return _build_health_payload()


@app.post(f"{prefix}/system/initialize-neon")
def initialize_neon_database(
    payload: NeonVerifyRequest,
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN)),
):
    """Super Admin tool: connects to Neon/PostgreSQL, pushes all tables, seeds Admin (1234/1234), and switches the live backend engine immediately."""
    url = normalize_database_url(payload.database_url)
    if not url.startswith("postgresql"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please paste a valid Neon / PostgreSQL URL starting with postgresql://",
        )
    try:
        target_engine = app_db.rebind_database(url)
        with target_engine.connect() as conn:
            conn.execute(text("SELECT 1"))

        from alembic import command
        from alembic.config import Config

        existing_tables = set(inspect(target_engine).get_table_names())
        cfg = Config(str(BASE_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BASE_DIR / "alembic"))
        cfg.set_main_option("sqlalchemy.url", url)
        if "permissions" in existing_tables and "alembic_version" not in existing_tables:
            command.stamp(cfg, "55b172e94737")
        command.upgrade(cfg, "head")
        _ensure_schema_columns(target_engine)

        tdb = app_db.SessionLocal()
        try:
            ensure_roles_and_permissions(tdb)
            ensure_primary_admin(tdb)
        finally:
            tdb.close()

        saved_env = _persist_env_database_url(url)
        env_var_configured = any(bool((os.getenv(k) or "").strip()) for k in POSTGRES_ENV_KEYS)
        table_count = len(inspect(target_engine).get_table_names())
        host = urlparse(url).hostname or "postgresql"
        return {
            "status": "initialized",
            "database_host": host,
            "table_count": table_count,
            "rebound_live": True,
            "saved_local_env": saved_env,
            "env_var_configured": env_var_configured,
            "message": (
                f"Live backend switched to {host} ({table_count} tables ready)! Everything you create now saves directly to Neon."
                if env_var_configured or saved_env
                else f"Live backend switched to {host} ({table_count} tables ready)! Also save DATABASE_URL in Render Environment Variables so Render restarts stay on Neon."
            ),
        }
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Connection to Neon/PostgreSQL failed: {exc}")
