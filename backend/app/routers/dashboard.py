from typing import Optional
import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.auth_audit import ActivityLog
from app.models.auction import AuctionResult
from app.models.match import Match, Standing
from app.models.player import Player, PlayerStatistic
from app.models.tournament import Tournament, TournamentTeam

router = APIRouter(tags=["Dashboard"])


@router.get("/dashboard/overview")
def get_dashboard_overview(tournament_id: Optional[uuid.UUID] = None, db: Session = Depends(get_db)):
    total_tournaments = db.query(Tournament).count()

    if not tournament_id:
        first_t = db.query(Tournament).order_by(Tournament.created_at.asc()).first()
        tournament_id = first_t.id if first_t else None

    p_q = db.query(Player)
    tt_q = db.query(TournamentTeam)
    m_q = db.query(Match)
    ar_q = db.query(AuctionResult)
    act_q = db.query(ActivityLog)

    if tournament_id:
        p_q = p_q.filter(Player.tournament_id == tournament_id)
        tt_q = tt_q.filter(TournamentTeam.tournament_id == tournament_id)
        m_q = m_q.filter(Match.tournament_id == tournament_id)
        ar_q = ar_q.filter(AuctionResult.tournament_id == tournament_id)
        act_q = act_q.filter(ActivityLog.tournament_id == tournament_id)

    all_players = p_q.all()
    all_tts = tt_q.all()
    all_matches = m_q.all()

    total_players = len(all_players)
    auctioned_players = sum(1 for p in all_players if p.availability_status == "SOLD")
    remaining_auction_players = sum(1 for p in all_players if p.availability_status in {"AVAILABLE", "UNSOLD"})
    total_teams = len(all_tts)
    total_auction_budget = sum(float(tt.initial_budget) for tt in all_tts)
    total_spent_budget = sum(float(tt.total_spent) for tt in all_tts)

    upcoming_matches_count = sum(1 for m in all_matches if m.status == "SCHEDULED")
    completed_matches_count = sum(1 for m in all_matches if m.status == "COMPLETED")
    live_matches_count = sum(1 for m in all_matches if m.status in {"LIVE", "HALFTIME"})

    # Top Goal Scorers
    stats_q = db.query(PlayerStatistic)
    if tournament_id:
        stats_q = stats_q.filter(PlayerStatistic.tournament_id == tournament_id)
    top_scorers_raw = stats_q.order_by(PlayerStatistic.goals.desc(), PlayerStatistic.assists.desc()).limit(6).all()
    top_scorers = [
        {
            "player_id": str(s.player_id),
            "name": s.player.full_name if s.player else "Unknown",
            "position": s.player.position if s.player else "-",
            "team_name": s.player.current_team.name if s.player and s.player.current_team else "Auction Pool",
            "goals": s.goals,
            "assists": s.assists,
            "overall_rating": s.player.overall_rating if s.player else 75,
        }
        for s in top_scorers_raw
    ]

    # Team Comparison Chart Data (Budget vs Spent & Points/GF)
    standings_map = {}
    if tournament_id:
        for st in db.query(Standing).filter(Standing.tournament_id == tournament_id).all():
            standings_map[st.team_id] = st

    team_comparison = []
    for tt in all_tts:
        st = standings_map.get(tt.team_id)
        team_comparison.append({
            "team_id": str(tt.team_id),
            "team_name": tt.team.name if tt.team else "Team",
            "short_name": tt.team.short_name if tt.team else "TM",
            "color": tt.team.primary_color if tt.team else "#10b981",
            "initial_budget": float(tt.initial_budget),
            "remaining_budget": float(tt.remaining_budget),
            "total_spent": float(tt.total_spent),
            "points": st.points if st else 0,
            "goals_for": st.goals_for if st else 0,
            "goals_against": st.goals_against if st else 0,
        })

    # Position Distribution for performance/pool chart
    pos_counts: dict[str, int] = {}
    for p in all_players:
        pos_counts[p.position] = pos_counts.get(p.position, 0) + 1

    # Latest Auction Activity
    latest_auctions = ar_q.order_by(AuctionResult.created_at.desc()).limit(6).all()
    latest_auction_activity = [
        {
            "id": str(r.id),
            "player_name": r.player.full_name if r.player else "Player",
            "position": r.player.position if r.player else "-",
            "team_name": r.winning_team.name if r.winning_team else "-",
            "final_status": r.final_status,
            "final_price": float(r.final_price),
            "created_at": r.created_at.isoformat(),
        }
        for r in latest_auctions
    ]

    # Upcoming & Recent Matches
    upcoming_list = [
        {
            "id": str(m.id),
            "home_team": m.home_team.name if m.home_team else "TBD",
            "home_short": m.home_team.short_name if m.home_team else "TBD",
            "away_team": m.away_team.name if m.away_team else "TBD",
            "away_short": m.away_team.short_name if m.away_team else "TBD",
            "match_date": m.match_date.isoformat(),
            "kickoff_time": m.kickoff_time,
            "venue": m.venue,
            "stage": m.stage,
        }
        for m in sorted([m for m in all_matches if m.status == "SCHEDULED"], key=lambda x: x.match_date)[:5]
    ]

    recent_results = [
        {
            "id": str(m.id),
            "home_team": m.home_team.name if m.home_team else "TBD",
            "home_short": m.home_team.short_name if m.home_team else "TBD",
            "away_team": m.away_team.name if m.away_team else "TBD",
            "away_short": m.away_team.short_name if m.away_team else "TBD",
            "home_score": m.home_score,
            "away_score": m.away_score,
            "match_date": m.match_date.isoformat(),
            "stage": m.stage,
        }
        for m in sorted([m for m in all_matches if m.status == "COMPLETED"], key=lambda x: x.match_date, reverse=True)[:5]
    ]

    recent_activities = [
        {
            "id": str(a.id),
            "action": a.action,
            "summary": a.summary,
            "actor_name": a.actor_name or "System",
            "created_at": a.created_at.isoformat(),
        }
        for a in act_q.order_by(ActivityLog.created_at.desc()).limit(8).all()
    ]

    return {
        "kpis": {
            "total_tournaments": total_tournaments,
            "total_registered_players": total_players,
            "total_participating_teams": total_teams,
            "total_auctioned_players": auctioned_players,
            "remaining_auction_players": remaining_auction_players,
            "total_auction_budget": total_auction_budget,
            "total_spent_budget": total_spent_budget,
            "upcoming_matches": upcoming_matches_count,
            "completed_matches": completed_matches_count,
            "live_matches": live_matches_count,
        },
        "team_comparison": team_comparison,
        "position_distribution": pos_counts,
        "top_scorers": top_scorers,
        "latest_auction_activity": latest_auction_activity,
        "upcoming_fixtures": upcoming_list,
        "recent_results": recent_results,
        "recent_activities": recent_activities,
    }
