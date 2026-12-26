import mimetypes
from pathlib import Path
from typing import Optional
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.player import MediaAsset


def normalize_storage_key(url_or_key: str) -> str:
    clean = (url_or_key or "").strip().lstrip("/")
    if clean.startswith("storage/"):
        clean = clean[len("storage/"):]
    return clean


def save_media_bytes(
    db: Session,
    storage_key: str,
    raw_bytes: bytes,
    content_type: Optional[str] = None,
) -> str:
    """Persists bytes both to disk (fast serving) and PostgreSQL/SQLite `media_assets` (Render restart safe)."""
    key = normalize_storage_key(storage_key)
    ctype = content_type or mimetypes.guess_type(key)[0] or "application/octet-stream"

    disk_path = settings.STORAGE_DIR / key
    disk_path.parent.mkdir(parents=True, exist_ok=True)
    disk_path.write_bytes(raw_bytes)

    existing = db.query(MediaAsset).filter(MediaAsset.storage_key == key).first()
    if existing:
        existing.content_type = ctype
        existing.data = raw_bytes
    else:
        db.add(MediaAsset(storage_key=key, content_type=ctype, data=raw_bytes))
    db.flush()
    return f"/storage/{key}"


def load_media_bytes(db: Session, url_or_key: str) -> Optional[tuple[bytes, str]]:
    """Loads file from disk or restores seamlessly from `media_assets` database table."""
    key = normalize_storage_key(url_or_key)
    if not key:
        return None
    disk_path = settings.STORAGE_DIR / key
    if disk_path.exists() and disk_path.is_file():
        ctype = mimetypes.guess_type(disk_path.name)[0] or "application/octet-stream"
        return disk_path.read_bytes(), ctype

    asset = db.query(MediaAsset).filter(MediaAsset.storage_key == key).first()
    if not asset:
        return None

    # Warm disk cache for subsequent requests
    try:
        disk_path.parent.mkdir(parents=True, exist_ok=True)
        disk_path.write_bytes(asset.data)
    except Exception:
        pass
    return asset.data, asset.content_type
