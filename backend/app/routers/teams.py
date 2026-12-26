from pathlib import Path
import secrets
from typing import Optional
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from app.core.config import settings
from app.core.database import get_db
from app.core.deps import (
    ROLE_SUPER_ADMIN,
    ROLE_TEAM_MANAGER,
    ROLE_TOURNAMENT_ADMIN,
    require_roles,
    write_activity_log,
)
from app.models.auction import AuctionBid, AuctionResult
from app.models.auth_audit import User
from app.models.match import Match, Standing
from app.models.tournament import Group, Team, TeamSquad, Tournament, TournamentTeam
from app.schemas.tournament import FormationUpdate, TeamCreate, TeamUpdate
from app.services.media_store import save_media_bytes
from app.services.websocket_manager import ws_manager

router = APIRouter(prefix="/teams", tags=["Teams & Squads"])


def _serialize_team(db: Session, tm: Team, tournament_id: Optional[uuid.UUID] = None) -> dict:
    if tournament_id:
        tt = (
            db.query(TournamentTeam)
            .filter(TournamentTeam.team_id == tm.id, TournamentTeam.tournament_id == tournament_id)
            .first()
        )
    else:
        tt = db.query(TournamentTeam).filter(TournamentTeam.team_id == tm.id).first()

    t_id = tt.tournament_id if tt else None
    squad_q = db.query(TeamSquad).filter(TeamSquad.team_id == tm.id)
    if t_id:
        squad_q = squad_q.filter(TeamSquad.tournament_id == t_id)
    squad_entries = squad_q.all()

    return {
        "id": str(tm.id),
        "name": tm.name,
        "short_name": tm.short_name,
        "logo_url": tm.logo_url,
        "primary_color": tm.primary_color,
        "secondary_color": tm.secondary_color,
        "owner_name": tm.owner_name,
        "captain_name": tm.captain_name,
        "manager_id": str(tm.manager_id) if tm.manager_id else None,
        "manager_name": tm.manager.full_name if tm.manager else None,
        "formation": tm.formation,
        "formation_layout": tm.formation_layout,
        "tournament_id": str(t_id) if t_id else None,
        "group_name": tt.group.name if tt and tt.group else None,
        "initial_budget": float(tt.initial_budget) if tt else 0.0,
        "remaining_budget": float(tt.remaining_budget) if tt else 0.0,
        "total_spent": float(tt.total_spent) if tt else 0.0,
        "squad_limit": tt.squad_limit if tt else 15,
        "player_count": len(squad_entries),
    }


@router.get("")
def list_teams(tournament_id: Optional[uuid.UUID] = None, db: Session = Depends(get_db)):
    if tournament_id:
        tts = (
            db.query(TournamentTeam)
            .options(joinedload(TournamentTeam.team).joinedload(Team.manager), joinedload(TournamentTeam.group))
            .filter(TournamentTeam.tournament_id == tournament_id)
            .all()
        )
        counts = dict(
            db.query(TeamSquad.team_id, func.count(TeamSquad.id))
            .filter(TeamSquad.tournament_id == tournament_id)
            .group_by(TeamSquad.team_id)
            .all()
        )
        res = []
        for tt in tts:
            tm = tt.team
            if not tm:
                continue
            res.append({
                "id": str(tm.id),
                "name": tm.name,
                "short_name": tm.short_name,
                "logo_url": tm.logo_url,
                "primary_color": tm.primary_color,
                "secondary_color": tm.secondary_color,
                "owner_name": tm.owner_name,
                "captain_name": tm.captain_name,
                "manager_id": str(tm.manager_id) if tm.manager_id else None,
                "manager_name": tm.manager.full_name if tm.manager else None,
                "formation": tm.formation,
                "formation_layout": tm.formation_layout,
                "tournament_id": str(tt.tournament_id),
                "group_name": tt.group.name if tt.group else None,
                "initial_budget": float(tt.initial_budget),
                "remaining_budget": float(tt.remaining_budget),
                "total_spent": float(tt.total_spent),
                "squad_limit": tt.squad_limit,
                "player_count": counts.get(tm.id, 0),
            })
        return res
    teams = db.query(Team).options(joinedload(Team.manager)).order_by(Team.name.asc()).all()
    return [_serialize_team(db, tm) for tm in teams]


@router.get("/{team_id}")
def get_team_detail(team_id: uuid.UUID, tournament_id: Optional[uuid.UUID] = None, db: Session = Depends(get_db)):
    tm = db.query(Team).filter(Team.id == team_id).first()
    if not tm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")

    base = _serialize_team(db, tm, tournament_id)
    t_uuid = uuid.UUID(base["tournament_id"]) if base["tournament_id"] else tournament_id

    sq_q = db.query(TeamSquad).filter(TeamSquad.team_id == tm.id)
    if t_uuid:
        sq_q = sq_q.filter(TeamSquad.tournament_id == t_uuid)
    squad = [
        {
            "id": str(s.id),
            "player_id": str(s.player_id),
            "player_code": s.player.player_code if s.player else None,
            "full_name": s.player.full_name if s.player else "Player",
            "position": s.player.position if s.player else "CM",
            "category": s.player.category if s.player else "CATEGORY_B",
            "overall_rating": s.player.overall_rating if s.player else 75,
            "jersey_number": s.player.jersey_number if s.player else 10,
            "photo_url": s.player.photo_url if s.player else None,
            "purchase_price": float(s.purchase_price),
            "assigned_slot": s.assigned_slot,
            "is_starter": s.is_starter,
            "is_captain": s.is_captain,
            "acquired_at": s.created_at.isoformat(),
        }
        for s in sq_q.order_by(TeamSquad.created_at.desc()).all()
    ]

    # Individual Team Auction Results History
    ar_q = db.query(AuctionResult).filter(AuctionResult.winning_team_id == tm.id)
    if t_uuid:
        ar_q = ar_q.filter(AuctionResult.tournament_id == t_uuid)
    auction_history = [
        {
            "id": str(r.id),
            "player_id": str(r.player_id),
            "player_name": r.player.full_name if r.player else "Player",
            "player_code": r.player.player_code if r.player else "-",
            "position": r.player.position if r.player else "-",
            "category": r.player.category if r.player else "-",
            "overall_rating": r.player.overall_rating if r.player else 75,
            "final_status": r.final_status,
            "final_price": float(r.final_price),
            "created_at": r.created_at.isoformat(),
        }
        for r in ar_q.order_by(AuctionResult.created_at.desc()).all()
    ]

    # Individual Team Bid Log History
    bids_q = db.query(AuctionBid).filter(AuctionBid.team_id == tm.id).order_by(AuctionBid.created_at.desc()).limit(30)
    bid_history = [
        {
            "id": str(b.id),
            "player_name": b.auction_player.player.full_name if b.auction_player and b.auction_player.player else "Player",
            "position": b.auction_player.player.position if b.auction_player and b.auction_player.player else "-",
            "amount": float(b.amount),
            "is_winning_bid": b.is_winning_bid,
            "created_at": b.created_at.isoformat(),
        }
        for b in bids_q.all()
    ]

    matches_q = db.query(Match).filter((Match.home_team_id == tm.id) | (Match.away_team_id == tm.id))
    if t_uuid:
        matches_q = matches_q.filter(Match.tournament_id == t_uuid)
    match_history = [
        {
            "id": str(m.id),
            "stage": m.stage,
            "match_date": m.match_date.isoformat(),
            "status": m.status,
            "home_team": m.home_team.name if m.home_team else "TBD",
            "away_team": m.away_team.name if m.away_team else "TBD",
            "home_score": m.home_score,
            "away_score": m.away_score,
        }
        for m in matches_q.order_by(Match.match_date.desc()).all()
    ]

    standing = None
    if t_uuid:
        st = db.query(Standing).filter(Standing.tournament_id == t_uuid, Standing.team_id == tm.id).first()
        if st:
            standing = {
                "position": st.position,
                "played": st.played,
                "won": st.won,
                "drawn": st.drawn,
                "lost": st.lost,
                "goals_for": st.goals_for,
                "goals_against": st.goals_against,
                "points": st.points,
                "form": st.form,
            }

    base["squad"] = squad
    base["auction_history"] = auction_history
    base["bid_history"] = bid_history
    base["matches"] = match_history
    base["standing"] = standing
    return base


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_team(
    payload: TeamCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    tm = Team(
        name=payload.name,
        short_name=payload.short_name.upper(),
        logo_url=payload.logo_url,
        primary_color=payload.primary_color,
        secondary_color=payload.secondary_color,
        owner_name=payload.owner_name,
        captain_name=payload.captain_name,
        manager_id=payload.manager_id,
        formation=payload.formation,
    )
    db.add(tm)
    db.flush()

    if payload.tournament_id:
        t = db.query(Tournament).filter(Tournament.id == payload.tournament_id).first()
        if not t:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")
        grp_id = None
        if payload.group_name:
            grp = db.query(Group).filter(Group.tournament_id == t.id, Group.name == payload.group_name).first()
            if not grp:
                grp = Group(tournament_id=t.id, name=payload.group_name, display_order=1)
                db.add(grp)
                db.flush()
            grp_id = grp.id

        budget = float(payload.initial_budget) if payload.initial_budget is not None else float(t.auction_budget)
        squad_lim = payload.squad_limit if payload.squad_limit is not None else t.squad_size

        db.add(TournamentTeam(
            tournament_id=t.id,
            team_id=tm.id,
            group_id=grp_id,
            initial_budget=budget,
            remaining_budget=budget,
            total_spent=0.0,
            squad_limit=squad_lim,
        ))
        db.add(Standing(tournament_id=t.id, group_id=grp_id, team_id=tm.id, position=1))

    write_activity_log(
        db,
        tournament_id=payload.tournament_id,
        actor=actor,
        action="TEAM_CREATED",
        entity_type="Team",
        entity_id=str(tm.id),
        summary=f"Entered team {tm.name} ({tm.short_name}) with squad size {payload.squad_limit or 'default'}.",
    )
    db.commit()
    db.refresh(tm)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "teams", "tournament_id": str(payload.tournament_id) if payload.tournament_id else None})
    return _serialize_team(db, tm, payload.tournament_id)


@router.patch("/{team_id}")
async def update_team(
    team_id: uuid.UUID,
    payload: TeamUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    tm = db.query(Team).filter(Team.id == team_id).first()
    if not tm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")

    data = payload.model_dump(exclude_unset=True)
    squad_limit = data.pop("squad_limit", None)
    initial_budget = data.pop("initial_budget", None)
    t_id = data.pop("tournament_id", None)

    for k, v in data.items():
        if k == "short_name" and v:
            v = v.upper()
        setattr(tm, k, v)

    if squad_limit is not None or initial_budget is not None:
        tt_q = db.query(TournamentTeam).filter(TournamentTeam.team_id == tm.id)
        if t_id:
            tt_q = tt_q.filter(TournamentTeam.tournament_id == t_id)
        tt = tt_q.first()
        if tt:
            if squad_limit is not None:
                tt.squad_limit = squad_limit
            if initial_budget is not None:
                if float(initial_budget) < float(tt.total_spent):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Initial budget cannot be less than already spent (${float(tt.total_spent):,.0f})",
                    )
                tt.initial_budget = float(initial_budget)
                tt.remaining_budget = float(initial_budget) - float(tt.total_spent)

    db.commit()
    db.refresh(tm)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "teams", "tournament_id": str(t_id) if t_id else None})
    return _serialize_team(db, tm, t_id)


@router.post("/{team_id}/logo")
async def upload_team_logo(
    team_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    tm = db.query(Team).filter(Team.id == team_id).first()
    if not tm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid image format")
    raw = await file.read()
    if len(raw) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Logo exceeds 5MB")
    filename = f"team_{tm.short_name}_{secrets.token_hex(4)}{ext}"
    tm.logo_url = save_media_bytes(db, f"uploads/{filename}", raw, file.content_type)
    db.commit()
    return _serialize_team(db, tm)


@router.put("/{team_id}/formation")
def save_formation(
    team_id: uuid.UUID,
    payload: FormationUpdate,
    tournament_id: Optional[uuid.UUID] = None,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, ROLE_TEAM_MANAGER)),
):
    tm = db.query(Team).filter(Team.id == team_id).first()
    if not tm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")
    role_name = actor.role.name if actor.role else ""
    if role_name == ROLE_TEAM_MANAGER and tm.manager_id != actor.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Captains can only manage their own team")

    tm.formation = payload.formation
    tm.formation_layout = {"slots": payload.slots}
    for slot in payload.slots:
        p_id = slot.get("player_id")
        if not p_id:
            continue
        q = db.query(TeamSquad).filter(TeamSquad.team_id == tm.id, TeamSquad.player_id == uuid.UUID(p_id))
        if tournament_id:
            q = q.filter(TeamSquad.tournament_id == tournament_id)
        entry = q.first()
        if entry:
            entry.assigned_slot = slot.get("assigned_slot")
            entry.is_starter = bool(slot.get("is_starter", True))
    db.commit()
    return get_team_detail(team_id, tournament_id, db)


@router.delete("/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_team(
    team_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    tm = db.query(Team).filter(Team.id == team_id).first()
    if not tm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")
    db.delete(tm)
    db.commit()
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "teams"})
