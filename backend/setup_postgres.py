"""Configure local pgAdmin PostgreSQL or Neon PostgreSQL, write backend/.env, push schema & verify tables."""
import argparse
from pathlib import Path
from urllib.parse import quote_plus
import psycopg
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session, sessionmaker
from alembic import command
from alembic.config import Config

from app.core.config import BASE_DIR, normalize_database_url
from app.services.seed import ensure_primary_admin, ensure_roles_and_permissions


def _ensure_local_db_exists(host: str, port: int, user: str, password: str, dbname: str) -> None:
    admin_dsn = f"postgresql://{quote_plus(user)}:{quote_plus(password)}@{host}:{port}/postgres"
    with psycopg.connect(admin_dsn, autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (dbname,))
            if not cur.fetchone():
                cur.execute(f'CREATE DATABASE "{dbname}"')
                print(f"Created PostgreSQL database '{dbname}'.")
            else:
                print(f"PostgreSQL database '{dbname}' already exists.")


def _write_env_file(database_url: str) -> Path:
    env_path = BASE_DIR / ".env"
    lines: list[str] = []
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()
    new_lines = [ln for ln in lines if not ln.strip().startswith("DATABASE_URL=")]
    new_lines.insert(0, f"DATABASE_URL={database_url}")
    env_path.write_text("\n".join(new_lines).strip() + "\n", encoding="utf-8")
    return env_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Connect BD United Arena to pgAdmin PostgreSQL or Neon PostgreSQL")
    parser.add_argument("--url", help="Full PostgreSQL / Neon URL (postgresql://...)")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5432)
    parser.add_argument("--user", default="postgres")
    parser.add_argument("--password", default="")
    parser.add_argument("--db", default="football_arena")
    parser.add_argument("--write-env", action="store_true", help="Write DATABASE_URL into backend/.env")
    args = parser.parse_args()

    if args.url:
        raw_url = args.url
    else:
        pw = args.password or input(f"Enter PostgreSQL password for user '{args.user}': ")
        _ensure_local_db_exists(args.host, args.port, args.user, pw, args.db)
        raw_url = f"postgresql://{quote_plus(args.user)}:{quote_plus(pw)}@{args.host}:{args.port}/{args.db}"

    url = normalize_database_url(raw_url)

    # Check if tables exist without alembic_version and stamp initial revision if needed
    eng = create_engine(url, pool_pre_ping=True)
    with eng.connect() as conn:
        conn.execute(text("SELECT 1"))
    insp = inspect(eng)
    existing_tables = set(insp.get_table_names())

    cfg = Config(str(BASE_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BASE_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)

    if "permissions" in existing_tables and "alembic_version" not in existing_tables:
        command.stamp(cfg, "55b172e94737")

    command.upgrade(cfg, "head")

    LocalSession = sessionmaker(bind=eng, autocommit=False, autoflush=False, expire_on_commit=False, class_=Session)
    db = LocalSession()
    try:
        ensure_roles_and_permissions(db)
        ensure_primary_admin(db)
    finally:
        db.close()

    if args.write_env or not args.url:
        env_path = _write_env_file(url)
        print(f"Saved DATABASE_URL to {env_path}")

    table_count = len(inspect(eng).get_table_names())
    print(f"SUCCESS: Connected to PostgreSQL ({table_count} tables verified, Admin 1234/1234 ready).")


if __name__ == "__main__":
    main()
