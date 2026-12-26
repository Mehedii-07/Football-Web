"""Push Alembic schema migrations and initialize roles + admin (1234/1234) on Neon PostgreSQL."""
import sys
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import BASE_DIR, normalize_database_url, settings
from app.services.seed import ensure_primary_admin, ensure_roles_and_permissions


def main() -> None:
    url = sys.argv[1] if len(sys.argv) > 1 else settings.normalized_database_url
    url = normalize_database_url(url)
    if not url.startswith("postgresql"):
        print("Pass your Neon PostgreSQL URL as an argument or set DATABASE_URL in .env.")
        print('Example: python init_neon.py "postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require"')
        sys.exit(1)

    eng = create_engine(url, pool_pre_ping=True)
    tables = set(inspect(eng).get_table_names())

    cfg = Config(str(BASE_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BASE_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)

    if "permissions" in tables and "alembic_version" not in tables:
        command.stamp(cfg, "55b172e94737")

    command.upgrade(cfg, "head")

    LocalSession = sessionmaker(bind=eng, autocommit=False, autoflush=False, expire_on_commit=False, class_=Session)
    db = LocalSession()
    try:
        ensure_roles_and_permissions(db)
        ensure_primary_admin(db)
    finally:
        db.close()

    final_tables = inspect(eng).get_table_names()
    print(f"Neon PostgreSQL initialized: {len(final_tables)} tables ready & Admin (1234/1234) configured!")


if __name__ == "__main__":
    main()
