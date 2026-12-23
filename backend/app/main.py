from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.models import Player, PlayerCard  # noqa: F401
from app.routers import auctions, auth, dashboard, matches, notifications_reports, players, teams, tournaments, voice
from app.services.card_generator import generate_player_card
from app.services.seed import ensure_primary_admin, ensure_roles_and_permissions, seed_demo_data
from app.services.standings import recalculate_standings

logger = logging.getLogger("bd_united_arena")


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Ensure storage directories exist
    _ = settings.uploads_dir, settings.cards_dir, settings.exports_dir
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_roles_and_permissions(db)
        if settings.AUTO_SEED_DEMO:
            try:
                seed_demo_data(db)
            except IntegrityError:
                db.rollback()
                logger.info("Seed already initialized by concurrent worker.")
            # Generate official PNG/PDF cards for any seeded players lacking a card
            for p in db.query(Player).all():
                has_card = db.query(PlayerCard).filter(PlayerCard.player_id == p.id, PlayerCard.is_latest.is_(True)).first()
                if not has_card:
                    generate_player_card(db, p)
            db.commit()
            # Ensure initial standings reflect completed sample matches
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
app.mount("/storage", StaticFiles(directory=str(settings.STORAGE_DIR)), name="storage")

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
    from sqlalchemy import inspect, text
    db_dialect = engine.dialect.name
    table_count = 0
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        table_count = len(inspect(engine).get_table_names())
    except Exception as exc:
        return {"status": "degraded", "service": "bd-united-arena-api", "database": db_dialect, "error": str(exc)}
    return {
        "status": "healthy",
        "service": "bd-united-arena-api",
        "database": db_dialect,
        "table_count": table_count,
    }
