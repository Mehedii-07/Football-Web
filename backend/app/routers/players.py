import csv
import io
from pathlib import Path
import secrets
from typing import Optional
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from openpyxl import load_workbook
from sqlalchemy.orm import Session, joinedload, selectinload
from app.core.config import settings
from app.core.database import get_db
from app.core.deps import ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, assert_tournament_access, require_roles, write_activity_log
from app.models.auth_audit import User
from app.models.player import Player, PlayerCard, PlayerStatistic
from app.models.tournament import Tournament
from app.schemas.player import PlayerCardOut, PlayerCreate, PlayerUpdate, VALID_CATEGORIES, VALID_POSITIONS
from app.services.card_extractor import extract_player_card_data
from app.services.card_generator import CARD_DESIGN_TAG, generate_player_card
from app.services.media_store import load_media_bytes, save_media_bytes
from app.services.websocket_manager import ws_manager

router = APIRouter(tags=["Players & Card Studio"])

ALLOWED_IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}


def _serialize_player(p: Player) -> dict:
    latest_card = next((c for c in p.cards if c.is_latest), None)
    return {
        "id": str(p.id),
        "tournament_id": str(p.tournament_id),
        "player_code": p.player_code,
        "full_name": p.full_name,
        "photo_url": p.photo_url,
        "custom_card_url": p.custom_card_url,
        "date_of_birth": p.date_of_birth.isoformat() if p.date_of_birth else None,
        "nationality": p.nationality,
        "position": p.position,
        "preferred_position": p.preferred_position,
        "jersey_number": p.jersey_number,
        "category": p.category,
        "base_price": float(p.base_price),
        "overall_rating": p.overall_rating,
        "playing_foot": p.playing_foot,
        "previous_team": p.previous_team,
        "description": p.description,
        "availability_status": p.availability_status,
        "sold_price": float(p.sold_price) if p.sold_price is not None else None,
        "current_team_id": str(p.current_team_id) if p.current_team_id else None,
        "current_team_name": p.current_team.name if p.current_team else None,
        "current_team_short": p.current_team.short_name if p.current_team else None,
        "pace": p.pace,
        "shooting": p.shooting,
        "passing": p.passing,
        "dribbling": p.dribbling,
        "defending": p.defending,
        "physical": p.physical,
        "latest_card": {
            "id": str(latest_card.id),
            "template_tier": latest_card.template_tier,
            "png_url": latest_card.png_url,
            "pdf_url": latest_card.pdf_url,
            "card_version": latest_card.card_version,
            "share_token": latest_card.share_token,
        } if latest_card else None,
        "stats": {
            "matches_played": p.statistics.matches_played,
            "goals": p.statistics.goals,
            "assists": p.statistics.assists,
            "yellow_cards": p.statistics.yellow_cards,
            "red_cards": p.statistics.red_cards,
            "clean_sheets": p.statistics.clean_sheets,
            "motm_awards": p.statistics.motm_awards,
        } if p.statistics else None,
    }


def _next_player_code(db: Session) -> str:
    count = db.query(Player).count() + 1001
    while db.query(Player).filter(Player.player_code == f"FA-{count}").first():
        count += 1
    return f"FA-{count}"


@router.get("/players")
def list_players(
    tournament_id: Optional[uuid.UUID] = None,
    search: Optional[str] = None,
    position: Optional[str] = None,
    category: Optional[str] = None,
    availability: Optional[str] = None,
    sort_by: str = Query(default="overall_rating"),
    sort_dir: str = Query(default="desc"),
    db: Session = Depends(get_db),
):
    q = db.query(Player).options(
        joinedload(Player.current_team),
        selectinload(Player.cards),
        joinedload(Player.statistics),
    )
    if tournament_id:
        q = q.filter(Player.tournament_id == tournament_id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Player.full_name.ilike(like))
            | (Player.player_code.ilike(like))
            | (Player.nationality.ilike(like))
        )
    if position:
        q = q.filter(Player.position == position)
    if category:
        q = q.filter(Player.category == category)
    if availability:
        q = q.filter(Player.availability_status == availability)

    sort_col = Player.overall_rating if sort_by == "overall_rating" else Player.base_price if sort_by == "base_price" else Player.full_name
    q = q.order_by(sort_col.asc() if sort_dir == "asc" else sort_col.desc())
    return [_serialize_player(p) for p in q.all()]


@router.get("/players/{player_id}")
def get_player(player_id: uuid.UUID, db: Session = Depends(get_db)):
    p = (
        db.query(Player)
        .options(
            joinedload(Player.current_team),
            selectinload(Player.cards),
            joinedload(Player.statistics),
        )
        .filter(Player.id == player_id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    return _serialize_player(p)


@router.post("/players", status_code=status.HTTP_201_CREATED)
async def create_player(
    payload: PlayerCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, payload.tournament_id)
    if payload.position not in VALID_POSITIONS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid position. Must be one of {sorted(VALID_POSITIONS)}")
    if payload.category not in VALID_CATEGORIES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid category. Must be one of {sorted(VALID_CATEGORIES)}")

    t = db.query(Tournament).filter(Tournament.id == payload.tournament_id).first()
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")

    p = Player(
        **payload.model_dump(),
        player_code=_next_player_code(db),
    )
    if not p.preferred_position:
        p.preferred_position = p.position
    db.add(p)
    db.flush()
    db.add(PlayerStatistic(tournament_id=p.tournament_id, player_id=p.id))
    # Automatically generate player card on registration
    generate_player_card(db, p)
    write_activity_log(
        db,
        tournament_id=p.tournament_id,
        actor=actor,
        action="PLAYER_REGISTERED",
        entity_type="Player",
        entity_id=str(p.id),
        summary=f"Registered {p.full_name} ({p.position}, OVR {p.overall_rating}) and generated {p.category} card.",
    )
    db.commit()
    db.refresh(p)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": str(p.tournament_id)})
    return _serialize_player(p)


@router.patch("/players/{player_id}")
async def update_player(
    player_id: uuid.UUID,
    payload: PlayerUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    p = db.query(Player).filter(Player.id == player_id).first()
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    assert_tournament_access(actor, p.tournament_id)

    updates = payload.model_dump(exclude_unset=True)
    if "position" in updates and updates["position"] not in VALID_POSITIONS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid position")
    if "category" in updates and updates["category"] not in VALID_CATEGORIES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid category")

    for k, v in updates.items():
        setattr(p, k, v)
    db.flush()
    # Automatically regenerate card when profile changes
    generate_player_card(db, p)
    db.commit()
    db.refresh(p)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": str(p.tournament_id)})
    return _serialize_player(p)


@router.delete("/players/{player_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_player(
    player_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    p = db.query(Player).filter(Player.id == player_id).first()
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    assert_tournament_access(actor, p.tournament_id)
    t_id = str(p.tournament_id)
    db.delete(p)
    db.commit()
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": t_id})


@router.post("/players/{player_id}/photo")
async def upload_player_photo(
    player_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    p = db.query(Player).filter(Player.id == player_id).first()
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    assert_tournament_access(actor, p.tournament_id)

    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXT:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PNG, JPG, JPEG, or WEBP images are allowed")

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Image exceeds 5MB limit")

    filename = f"player_{p.player_code}_{secrets.token_hex(4)}{ext}"
    p.photo_url = save_media_bytes(db, f"uploads/{filename}", content, file.content_type)
    db.flush()
    generate_player_card(db, p)
    db.commit()
    db.refresh(p)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": str(p.tournament_id)})
    return _serialize_player(p)


@router.post("/cards/extract")
async def extract_custom_card(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    """Uploads a user-created player card image, stores it in PostgreSQL/disk, and extracts player info, category & card value."""
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXT:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PNG, JPG, JPEG, or WEBP card images are allowed")

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Card image exceeds 5MB limit")

    try:
        extracted = extract_player_card_data(content, file.filename or f"card{ext}")
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid image file: {exc}")

    key = f"uploads/custom_card_{secrets.token_hex(6)}{ext}"
    custom_card_url = save_media_bytes(db, key, content, file.content_type)
    db.commit()
    return {
        "custom_card_url": custom_card_url,
        **extracted,
    }


@router.post("/players/{player_id}/custom-card")
async def upload_player_custom_card(
    player_id: uuid.UUID,
    apply_extracted: bool = Query(default=False),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    """Attaches a custom imported player card to an existing player and syncs it to Auction & Card Studio."""
    p = db.query(Player).filter(Player.id == player_id).first()
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    assert_tournament_access(actor, p.tournament_id)

    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXT:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PNG, JPG, JPEG, or WEBP images are allowed")

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Image exceeds 5MB limit")

    extracted = extract_player_card_data(content, file.filename or f"card{ext}")
    key = f"uploads/custom_card_{p.player_code}_{secrets.token_hex(4)}{ext}"
    p.custom_card_url = save_media_bytes(db, key, content, file.content_type)

    if apply_extracted:
        p.category = extracted["category"]
        p.base_price = extracted["base_price"]
        p.overall_rating = extracted["overall_rating"]
        p.position = extracted["position"]

    db.flush()
    generate_player_card(db, p)
    db.commit()
    db.refresh(p)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": str(p.tournament_id)})
    return {
        "player": _serialize_player(p),
        "extracted": extracted,
    }


@router.post("/players/import")
async def bulk_import_players(
    tournament_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, tournament_id)
    raw = await file.read()
    ext = Path(file.filename or "").suffix.lower()
    rows: list[dict] = []

    if ext == ".csv":
        text = raw.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
        rows = [dict(r) for r in reader]
    elif ext in {".xlsx", ".xlsm"}:
        wb = load_workbook(io.BytesIO(raw), read_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        headers = [str(h).strip() if h else "" for h in next(it, [])]
        for vals in it:
            if any(vals):
                rows.append(dict(zip(headers, vals)))
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Upload a .csv or .xlsx file")

    imported = 0
    errors = []
    for idx, r in enumerate(rows, start=2):
        try:
            name = str(r.get("full_name") or r.get("name") or "").strip()
            pos = str(r.get("position") or "CM").strip().upper()
            cat = str(r.get("category") or "CATEGORY_B").strip().upper()
            if not name or pos not in VALID_POSITIONS:
                raise ValueError("Missing full_name or invalid position")
            if cat not in VALID_CATEGORIES:
                cat = "CATEGORY_B"
            p = Player(
                tournament_id=tournament_id,
                player_code=_next_player_code(db),
                full_name=name,
                nationality=str(r.get("nationality") or "International"),
                position=pos,
                preferred_position=pos,
                jersey_number=int(r.get("jersey_number") or 10),
                category=cat,
                base_price=float(r.get("base_price") or 150000),
                overall_rating=int(r.get("overall_rating") or 76),
                playing_foot=str(r.get("playing_foot") or "Right"),
                previous_team=str(r.get("previous_team") or "Free Agent Pool"),
            )
            db.add(p)
            db.flush()
            db.add(PlayerStatistic(tournament_id=tournament_id, player_id=p.id))
            generate_player_card(db, p)
            imported += 1
        except Exception as exc:
            errors.append(f"Row {idx}: {exc}")

    db.commit()
    return {"imported": imported, "errors": errors}


@router.post("/cards/{player_id}/generate", response_model=PlayerCardOut)
async def regenerate_card(
    player_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    p = db.query(Player).filter(Player.id == player_id).first()
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    assert_tournament_access(actor, p.tournament_id)
    card = generate_player_card(db, p)
    db.commit()
    db.refresh(card)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": str(p.tournament_id)})
    return card


@router.post("/cards/regenerate-all")
async def regenerate_all_cards(
    tournament_id: Optional[uuid.UUID] = Query(default=None),
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    q = db.query(Player)
    if tournament_id:
        assert_tournament_access(actor, tournament_id)
        q = q.filter(Player.tournament_id == tournament_id)
    players = q.all()
    for p in players:
        generate_player_card(db, p)
    db.commit()
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "players", "tournament_id": str(tournament_id) if tournament_id else None})
    return {"regenerated": len(players)}


@router.get("/cards/share/{share_token}")
def get_shared_card(share_token: str, db: Session = Depends(get_db)):
    card = db.query(PlayerCard).filter(PlayerCard.share_token == share_token).first()
    if not card:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared card not found")
    return {
        "card_id": str(card.id),
        "template_tier": card.template_tier,
        "png_url": card.png_url,
        "pdf_url": card.pdf_url,
        "player": _serialize_player(card.player),
    }


@router.get("/cards/{player_id}/download")
def download_card(player_id: uuid.UUID, fmt: str = Query(default="png"), db: Session = Depends(get_db)):
    from fastapi import Response
    p = db.query(Player).filter(Player.id == player_id).first()
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")
    card = db.query(PlayerCard).filter(PlayerCard.player_id == player_id, PlayerCard.is_latest.is_(True)).first()
    if not card or (not p.custom_card_url and CARD_DESIGN_TAG not in card.png_url):
        card = generate_player_card(db, p)
        db.commit()
    rel = card.pdf_url if fmt == "pdf" else card.png_url
    loaded = load_media_bytes(db, rel)
    if not loaded:
        card = generate_player_card(db, p)
        db.commit()
        rel = card.pdf_url if fmt == "pdf" else card.png_url
        loaded = load_media_bytes(db, rel)
    if not loaded:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card asset could not be generated")
    raw_bytes, _ = loaded
    media = "application/pdf" if fmt == "pdf" else "image/png"
    safe_name = f"{p.player_code}_{p.full_name.replace(' ', '_')}.{fmt}"
    return Response(
        content=raw_bytes,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )
