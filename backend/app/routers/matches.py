from typing import Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session, joinedload
from app.core.database import get_db
from app.core.deps import ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, assert_tournament_access, require_roles, write_activity_log
from app.models.auth_audit import Notification, User
from app.models.match import Match, MatchEvent, Standing, TournamentBracket
from app.models.player import Player, PlayerStatistic
from app.models.tournament import Tournament
from app.schemas.match import FixtureGenerateRequest, MatchCreate, MatchEventCreate, MatchUpdate
from app.services.fixtures import advance_knockout_winner, generate_fixtures, generate_knockout_from_standings
from app.services.standings import recalculate_player_statistics, recalculate_standings
from app.services.websocket_manager import ws_manager

router = APIRouter(tags=["Matches, Standings, Stats & Brackets"])


def _serialize_match(m: Match) -> dict:
    return {
        "id": str(m.id),
        "tournament_id": str(m.tournament_id),
        "group_id": str(m.group_id) if m.group_id else None,
        "group_name": m.group.name if m.group else None,
        "home_team_id": str(m.home_team_id) if m.home_team_id else None,
        "home_team_name": m.home_team.name if m.home_team else "TBD",
        "home_team_short": m.home_team.short_name if m.home_team else "TBD",
        "home_team_color": m.home_team.primary_color if m.home_team else "#10b981",
        "away_team_id": str(m.away_team_id) if m.away_team_id else None,
        "away_team_name": m.away_team.name if m.away_team else "TBD",
        "away_team_short": m.away_team.short_name if m.away_team else "TBD",
        "away_team_color": m.away_team.primary_color if m.away_team else "#3b82f6",
        "stage": m.stage,
        "round_number": m.round_number,
        "match_number": m.match_number,
        "match_date": m.match_date.isoformat(),
        "kickoff_time": m.kickoff_time,
        "venue": m.venue,
        "referee": m.referee,
        "status": m.status,
        "home_score": m.home_score,
        "away_score": m.away_score,
        "home_penalties": m.home_penalties,
        "away_penalties": m.away_penalties,
        "minute_elapsed": m.minute_elapsed,
        "winner_team_id": str(m.winner_team_id) if m.winner_team_id else None,
        "motm_player_id": str(m.motm_player_id) if m.motm_player_id else None,
        "motm_player_name": m.motm_player.full_name if m.motm_player else None,
        "events": [
            {
                "id": str(e.id),
                "team_id": str(e.team_id),
                "team_name": e.team.short_name if e.team else "-",
                "player_id": str(e.player_id) if e.player_id else None,
                "player_name": e.player.full_name if e.player else None,
                "assist_player_id": str(e.assist_player_id) if e.assist_player_id else None,
                "assist_player_name": e.assist_player.full_name if e.assist_player else None,
                "event_type": e.event_type,
                "minute": e.minute,
                "description": e.description,
            }
            for e in m.events
        ],
    }


@router.get("/matches")
def list_matches(
    tournament_id: Optional[uuid.UUID] = None,
    status_filter: Optional[str] = None,
    stage: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Match)
    if tournament_id:
        q = q.filter(Match.tournament_id == tournament_id)
    if status_filter:
        q = q.filter(Match.status == status_filter)
    if stage:
        q = q.filter(Match.stage == stage)
    return [_serialize_match(m) for m in q.order_by(Match.round_number.asc(), Match.match_date.asc(), Match.match_number.asc()).all()]


@router.post("/matches", status_code=status.HTTP_201_CREATED)
def create_match(
    payload: MatchCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, payload.tournament_id)
    if payload.home_team_id == payload.away_team_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Home and away teams must differ")
    last = db.query(Match).filter(Match.tournament_id == payload.tournament_id).order_by(Match.match_number.desc()).first()
    m = Match(**payload.model_dump(), match_number=(last.match_number + 1) if last else 1)
    db.add(m)
    db.commit()
    db.refresh(m)
    return _serialize_match(m)


@router.post("/matches/generate")
def api_generate_fixtures(
    payload: FixtureGenerateRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, payload.tournament_id)
    t = db.query(Tournament).filter(Tournament.id == payload.tournament_id).first()
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")
    created = generate_fixtures(
        db,
        t,
        mode=payload.mode,
        start_date=payload.start_date,
        days_between_rounds=payload.days_between_rounds,
        double_round_robin=payload.double_round_robin,
    )
    write_activity_log(
        db,
        tournament_id=t.id,
        actor=actor,
        action="FIXTURES_GENERATED",
        entity_type="Tournament",
        entity_id=str(t.id),
        summary=f"Generated {len(created)} fixtures ({payload.mode}).",
    )
    db.commit()
    return {"created_count": len(created), "matches": [_serialize_match(m) for m in created]}


@router.patch("/matches/{match_id}")
async def update_match(
    match_id: uuid.UUID,
    payload: MatchUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    m = db.query(Match).filter(Match.id == match_id).first()
    if not m:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")
    assert_tournament_access(actor, m.tournament_id)

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(m, k, v)

    if m.status == "COMPLETED":
        if m.home_score > m.away_score:
            m.winner_team_id = m.home_team_id
        elif m.away_score > m.home_score:
            m.winner_team_id = m.away_team_id
        recalculate_standings(db, m.tournament_id)
        recalculate_player_statistics(db, m.tournament_id)
        advance_knockout_winner(db, m)
        db.add(Notification(
            tournament_id=m.tournament_id,
            event_type="MATCH_RESULT",
            title=f"FT: {m.home_team.short_name if m.home_team else 'HOM'} {m.home_score} - {m.away_score} {m.away_team.short_name if m.away_team else 'AWY'}",
            message="Match completed and league standings updated automatically.",
        ))

    db.commit()
    db.refresh(m)
    serialized = _serialize_match(m)
    await ws_manager.broadcast(f"matches:{m.tournament_id}", {"event": "MATCH_UPDATED", "match": serialized})
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "matches", "tournament_id": str(m.tournament_id)})
    return serialized


@router.post("/matches/{match_id}/events")
async def add_match_event(
    match_id: uuid.UUID,
    payload: MatchEventCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    m = db.query(Match).filter(Match.id == match_id).first()
    if not m:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")
    assert_tournament_access(actor, m.tournament_id)

    ev = MatchEvent(match_id=m.id, **payload.model_dump())
    db.add(ev)

    if payload.event_type in {"GOAL", "PENALTY"}:
        if payload.team_id == m.home_team_id:
            m.home_score += 1
        elif payload.team_id == m.away_team_id:
            m.away_score += 1
    elif payload.event_type == "OWN_GOAL":
        if payload.team_id == m.home_team_id:
            m.away_score += 1
        elif payload.team_id == m.away_team_id:
            m.home_score += 1
    elif payload.event_type == "MOTM" and payload.player_id:
        m.motm_player_id = payload.player_id

    if m.status == "SCHEDULED":
        m.status = "LIVE"
    m.minute_elapsed = max(m.minute_elapsed, payload.minute)

    db.flush()
    recalculate_player_statistics(db, m.tournament_id)
    if m.status == "COMPLETED":
        recalculate_standings(db, m.tournament_id)
    db.commit()
    db.refresh(m)

    serialized = _serialize_match(m)
    await ws_manager.broadcast(f"matches:{m.tournament_id}", {"event": "MATCH_EVENT", "match": serialized})
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "matches", "tournament_id": str(m.tournament_id)})
    return serialized


@router.delete("/matches/{match_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_match(
    match_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    m = db.query(Match).filter(Match.id == match_id).first()
    if not m:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")
    assert_tournament_access(actor, m.tournament_id)
    t_id = m.tournament_id
    db.delete(m)
    db.flush()
    recalculate_standings(db, t_id)
    recalculate_player_statistics(db, t_id)
    db.commit()


@router.get("/standings/{tournament_id}")
def get_standings(tournament_id: uuid.UUID, group_id: Optional[uuid.UUID] = None, db: Session = Depends(get_db)):
    q = (
        db.query(Standing)
        .options(joinedload(Standing.team), joinedload(Standing.group))
        .filter(Standing.tournament_id == tournament_id)
    )
    if group_id:
        q = q.filter(Standing.group_id == group_id)
    rows = q.order_by(Standing.position.asc()).all()
    if not rows:
        rows = recalculate_standings(db, tournament_id)
        db.commit()
        if group_id:
            rows = [r for r in rows if r.group_id == group_id]
    return [
        {
            "id": str(r.id),
            "position": r.position,
            "team_id": str(r.team_id),
            "team_name": r.team.name if r.team else "Team",
            "team_short": r.team.short_name if r.team else "TM",
            "team_color": r.team.primary_color if r.team else "#10b981",
            "team_logo": r.team.logo_url if r.team else None,
            "group_id": str(r.group_id) if r.group_id else None,
            "group_name": r.group.name if r.group else None,
            "played": r.played,
            "won": r.won,
            "drawn": r.drawn,
            "lost": r.lost,
            "goals_for": r.goals_for,
            "goals_against": r.goals_against,
            "goal_difference": r.goal_difference,
            "points": r.points,
            "form": r.form,
            "qualification_status": r.qualification_status,
        }
        for r in rows
    ]


@router.get("/statistics/{tournament_id}")
def get_tournament_statistics(tournament_id: uuid.UUID, db: Session = Depends(get_db)):
    stats = (
        db.query(PlayerStatistic)
        .options(joinedload(PlayerStatistic.player).joinedload(Player.current_team))
        .filter(PlayerStatistic.tournament_id == tournament_id)
        .all()
    )

    def _row(s: PlayerStatistic) -> dict:
        p = s.player
        return {
            "player_id": str(s.player_id),
            "player_name": p.full_name if p else "Player",
            "player_code": p.player_code if p else "-",
            "position": p.position if p else "-",
            "overall_rating": p.overall_rating if p else 75,
            "team_name": p.current_team.name if p and p.current_team else "Auction Pool",
            "matches_played": s.matches_played,
            "goals": s.goals,
            "assists": s.assists,
            "clean_sheets": s.clean_sheets,
            "saves": s.saves,
            "motm_awards": s.motm_awards,
            "yellow_cards": s.yellow_cards,
            "red_cards": s.red_cards,
            "rating_points": s.rating_points,
        }

    rows = [_row(s) for s in stats]
    return {
        "all_players": sorted(rows, key=lambda x: (x["rating_points"], x["goals"]), reverse=True),
        "golden_boot": sorted(rows, key=lambda x: (x["goals"], x["assists"]), reverse=True)[:10],
        "top_assists": sorted(rows, key=lambda x: (x["assists"], x["goals"]), reverse=True)[:10],
        "best_goalkeepers": sorted([r for r in rows if r["position"] == "GK"], key=lambda x: (x["clean_sheets"], x["saves"]), reverse=True)[:10],
        "most_clean_sheets": sorted(rows, key=lambda x: x["clean_sheets"], reverse=True)[:10],
        "most_motm": sorted(rows, key=lambda x: x["motm_awards"], reverse=True)[:10],
        "most_yellow_cards": sorted(rows, key=lambda x: x["yellow_cards"], reverse=True)[:10],
        "most_red_cards": sorted(rows, key=lambda x: x["red_cards"], reverse=True)[:10],
        "player_of_tournament": sorted(rows, key=lambda x: (x["rating_points"], x["motm_awards"], x["goals"]), reverse=True)[:5],
    }


@router.get("/brackets/{tournament_id}")
def get_brackets(tournament_id: uuid.UUID, db: Session = Depends(get_db)):
    brackets = (
        db.query(TournamentBracket)
        .filter(TournamentBracket.tournament_id == tournament_id)
        .order_by(TournamentBracket.round_order.asc(), TournamentBracket.slot_number.asc())
        .all()
    )
    return [
        {
            "id": str(b.id),
            "round_name": b.round_name,
            "round_order": b.round_order,
            "slot_number": b.slot_number,
            "match_id": str(b.match_id) if b.match_id else None,
            "home_team_id": str(b.home_team_id) if b.home_team_id else None,
            "home_team_name": b.home_team.name if b.home_team else (b.home_seed_label or "TBD"),
            "home_team_short": b.home_team.short_name if b.home_team else "TBD",
            "home_score": b.match.home_score if b.match else 0,
            "away_team_id": str(b.away_team_id) if b.away_team_id else None,
            "away_team_name": b.away_team.name if b.away_team else (b.away_seed_label or "TBD"),
            "away_team_short": b.away_team.short_name if b.away_team else "TBD",
            "away_score": b.match.away_score if b.match else 0,
            "winner_team_id": str(b.winner_team_id) if b.winner_team_id else None,
            "winner_team_name": b.winner_team.name if b.winner_team else None,
            "match_status": b.match.status if b.match else "SCHEDULED",
        }
        for b in brackets
    ]


@router.post("/brackets/{tournament_id}/generate")
def api_generate_brackets(
    tournament_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, tournament_id)
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tournament not found")
    recalculate_standings(db, tournament_id)
    generate_knockout_from_standings(db, t)
    db.commit()
    return get_brackets(tournament_id, db)


@router.websocket("/ws/matches/{tournament_id}")
async def matches_websocket(websocket: WebSocket, tournament_id: uuid.UUID):
    room = f"matches:{tournament_id}"
    await ws_manager.connect(room, websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "PONG"})
    except WebSocketDisconnect:
        await ws_manager.disconnect(room, websocket)
    except Exception:
        await ws_manager.disconnect(room, websocket)
