"""Push Alembic schema migrations and initialize roles + admin (1234/1234) on Neon PostgreSQL."""
import sys
from alembic import command
from alembic.config import Config
from app.core.config import normalize_database_url, settings
from app.core.database import SessionLocal
from app.services.seed import ensure_primary_admin, ensure_roles_and_permissions


def main() -> None:
    url = sys.argv[1] if len(sys.argv) > 1 else settings.normalized_database_url
    url = normalize_database_url(url)
    if not url.startswith("postgresql"):
        print("Pass your Neon PostgreSQL URL as an argument or set DATABASE_URL in .env.")
        print('Example: python init_neon.py "postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require"')
        sys.exit(1)

    settings.DATABASE_URL = url
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(cfg, "head")

    db = SessionLocal()
    try:
        ensure_roles_and_permissions(db)
        ensure_primary_admin(db)
    finally:
        db.close()
    print("Neon PostgreSQL tables and Admin (1234/1234) initialized successfully!")


if __name__ == "__main__":
    main()
