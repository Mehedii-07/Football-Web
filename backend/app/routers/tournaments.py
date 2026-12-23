import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, assert_tournament_access, require_roles, write_activity_log, write_audit_log
from app.models.auth_audit import User
from app.models.tournament import Group, Tournament
from app.schemas.tournament import TournamentCreate, TournamentOut, TournamentUpdate
from app.services.websocket_manager import ws_manager

router = APIRouter(prefix="/tournaments", tags=["Tournaments"])


@router.get("", response_model=list[TournamentOut])
def list_tournaments(db: Session = Depends(get_db)):
    return db.query(Tournament).order_by(Tournament.created_at.desc()).all()


@router.get("/{tournament_id}", response_model=TournamentOut)
def get_tournament(tournament_id: uuid.UUID, db: Session = Depends(get_db)):
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")
    return t


@router.post("", response_model=TournamentOut, status_code=status.HTTP_201_CREATED)
async def create_tournament(
    payload: TournamentCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date must be on or after start date")

    t = Tournament(**payload.model_dump())
    db.add(t)
    db.flush()

    if t.format in {"GROUP_KNOCKOUT", "LEAGUE_KNOCKOUT"}:
        db.add(Group(tournament_id=t.id, name="Group A", display_order=1))
        db.add(Group(tournament_id=t.id, name="Group B", display_order=2))

    write_activity_log(
        db,
        tournament_id=t.id,
        actor=actor,
        action="TOURNAMENT_CREATED",
        entity_type="Tournament",
        entity_id=str(t.id),
        summary=f"Created tournament '{t.name}' ({t.format}).",
    )
    write_audit_log(db, actor=actor, action="TOURNAMENT_CREATE", resource="Tournament", resource_id=str(t.id))
    db.commit()
    db.refresh(t)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "tournaments", "tournament_id": str(t.id)})
    return t


@router.patch("/{tournament_id}", response_model=TournamentOut)
async def update_tournament(
    tournament_id: uuid.UUID,
    payload: TournamentUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, tournament_id)
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    write_audit_log(db, actor=actor, action="TOURNAMENT_UPDATE", resource="Tournament", resource_id=str(t.id))
    db.commit()
    db.refresh(t)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "tournaments", "tournament_id": str(t.id)})
    return t


@router.delete("/{tournament_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_tournament(
    tournament_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN)),
):
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")
    db.delete(t)
    write_audit_log(db, actor=actor, action="TOURNAMENT_DELETE", resource="Tournament", resource_id=str(tournament_id))
    db.commit()
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "tournaments", "tournament_id": str(tournament_id)})


@router.get("/{tournament_id}/groups")
def list_groups(tournament_id: uuid.UUID, db: Session = Depends(get_db)):
    groups = db.query(Group).filter(Group.tournament_id == tournament_id).order_by(Group.display_order).all()
    return [{"id": str(g.id), "name": g.name, "display_order": g.display_order} for g in groups]
