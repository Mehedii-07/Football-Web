import os
from pathlib import Path
from typing import List
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent.parent
POSTGRES_ENV_KEYS = (
    "DATABASE_URL",
    "NEON_DATABASE_URL",
    "POSTGRES_URL",
    "POSTGRESQL_URL",
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL_NON_POOLING",
)


_STRIP_PG_PARAMS = {"channel_binding", "pgbouncer", "schema", "connection_limit", "pool_timeout"}


def normalize_database_url(raw_url: str) -> str:
    """Normalizes Neon/Render/pgAdmin postgres:// or postgresql:// URLs to SQLAlchemy psycopg3 driver."""
    url = (raw_url or "").strip().strip('"').strip("'")
    if url.startswith("psql "):
        url = url[5:].strip().strip('"').strip("'")
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://") and "+psycopg" not in url:
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    if url.startswith("postgresql"):
        parsed = urlparse(url)
        query_pairs = [
            (k, v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=True)
            if k.lower() not in _STRIP_PG_PARAMS
        ]
        if "neon.tech" in url and not any(k.lower() == "sslmode" for k, _ in query_pairs):
            query_pairs.append(("sslmode", "require"))
        url = urlunparse(parsed._replace(query=urlencode(query_pairs)))
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR / ".env"), str(BASE_DIR.parent / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "BD United Arena API"
    APP_VERSION: str = "1.1.0"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'football_arena.db').as_posix()}"

    JWT_SECRET_KEY: str = "football-arena-dev-jwt-secret-key-2026-change-in-prod"
    JWT_REFRESH_SECRET_KEY: str = "football-arena-dev-refresh-secret-key-2026-change-in-prod"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    CORS_ORIGINS: str = "http://localhost:4200,http://127.0.0.1:4200"
    CORS_ORIGIN_REGEX: str = r"https://.*\.vercel\.app"
    STORAGE_DIR: Path = BASE_DIR / "storage"
    MAX_UPLOAD_SIZE_BYTES: int = 5 * 1024 * 1024
    AUTO_SEED_DEMO: bool = False
    ADMIN_USERNAME: str = "1234"
    ADMIN_EMAIL: str = "1234@footballarena.io"
    ADMIN_PASSWORD: str = "1234"

    # Optional TURN server credentials for restricted mobile/NAT networks
    TURN_URL: str = ""
    TURN_USERNAME: str = ""
    TURN_CREDENTIAL: str = ""

    # Auction & Rate-limiting rules
    BID_RATE_LIMIT_MAX_REQUESTS: int = 30
    BID_RATE_LIMIT_WINDOW_SECONDS: int = 10
    DEFAULT_AUCTION_TIMER_SECONDS: int = 30
    DEFAULT_MIN_BID_INCREMENT: float = 50000.0

    @property
    def normalized_database_url(self) -> str:
        default_sqlite = f"sqlite:///{(BASE_DIR / 'football_arena.db').as_posix()}"
        raw = self.DATABASE_URL
        if not raw or raw == default_sqlite:
            for key in POSTGRES_ENV_KEYS:
                env_val = (os.getenv(key) or "").strip()
                if env_val:
                    raw = env_val
                    break
        return normalize_database_url(raw)

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def uploads_dir(self) -> Path:
        p = self.STORAGE_DIR / "uploads"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def cards_dir(self) -> Path:
        p = self.STORAGE_DIR / "cards"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def exports_dir(self) -> Path:
        p = self.STORAGE_DIR / "exports"
        p.mkdir(parents=True, exist_ok=True)
        return p


settings = Settings()
