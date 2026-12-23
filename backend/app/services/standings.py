import uuid
from collections import defaultdict
from sqlalchemy.orm import Session
from app.models.match import Match, MatchEvent, Standing
from app.models.player import Player, PlayerStatistic
from app.models.tournament import Tournament, TournamentTeam


def recalculate_standings(db: Session, tournament_id: uuid.UUID) -> list[Standing]:
    tournament = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not tournament:
        return []

    enrolled = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament_id).all()
    completed_matches = (
        db.query(Match)
        .filter(
            Match.tournament_id == tournament_id,
            Match.status == "COMPLETED",
            Match.stage.in_(["LEAGUE", "GROUP"]),
        )
        .order_by(Match.match_date.asc(), Match.match_number.asc())
        .all()
    )

    stats: dict[uuid.UUID, dict] = {}
    h2h_points: dict[tuple[uuid.UUID, uuid.UUID], int] = defaultdict(int)

    for entry in enrolled:
        stats[entry.team_id] = {
            "group_id": entry.group_id,
            "played": 0,
            "won": 0,
            "drawn": 0,
            "lost": 0,
            "gf": 0,
            "ga": 0,
            "pts": 0,
            "form": [],
        }

    for m in completed_matches:
        if not m.home_team_id or not m.away_team_id:
            continue
        if m.home_team_id not in stats or m.away_team_id not in stats:
            continue

        hs, as_ = m.home_score, m.away_score
        home = stats[m.home_team_id]
        away = stats[m.away_team_id]

        home["played"] += 1
        away["played"] += 1
        home["gf"] += hs
        home["ga"] += as_
        away["gf"] += as_
        away["ga"] += hs

        if hs > as_:
            home["won"] += 1
            home["pts"] += 3
            home["form"].append("W")
            away["lost"] += 1
            away["form"].append("L")
            h2h_points[(m.home_team_id, m.away_team_id)] += 3
        elif as_ > hs:
            away["won"] += 1
            away["pts"] += 3
            away["form"].append("W")
            home["lost"] += 1
            home["form"].append("L")
            h2h_points[(m.away_team_id, m.home_team_id)] += 3
        else:
            home["drawn"] += 1
            away["drawn"] += 1
            home["pts"] += 1
            away["pts"] += 1
            home["form"].append("D")
            away["form"].append("D")
            h2h_points[(m.home_team_id, m.away_team_id)] += 1
            h2h_points[(m.away_team_id, m.home_team_id)] += 1

    # Persist into Standing rows
    existing = {s.team_id: s for s in db.query(Standing).filter(Standing.tournament_id == tournament_id).all()}
    rows: list[Standing] = []
    for team_id, st in stats.items():
        row = existing.get(team_id)
        if not row:
            row = Standing(tournament_id=tournament_id, team_id=team_id)
            db.add(row)
        row.group_id = st["group_id"]
        row.played = st["played"]
        row.won = st["won"]
        row.drawn = st["drawn"]
        row.lost = st["lost"]
        row.goals_for = st["gf"]
        row.goals_against = st["ga"]
        row.goal_difference = st["gf"] - st["ga"]
        row.points = st["pts"]
        row.form = "".join(st["form"][-5:])
        rows.append(row)

    # Sort by Points, GD, GF, then Head-to-Head if enabled
    def sort_key(r: Standing):
        h2h_score = 0
        if tournament.head_to_head_tiebreaker:
            for other in rows:
                if other.team_id != r.team_id and other.points == r.points:
                    h2h_score += h2h_points[(r.team_id, other.team_id)] - h2h_points[(other.team_id, r.team_id)]
        return (r.points, r.goal_difference, r.goals_for, h2h_score)

    rows.sort(key=sort_key, reverse=True)
    qualify_cutoff = max(2, len(rows) // 2) if len(rows) >= 4 else len(rows)
    for pos, r in enumerate(rows, start=1):
        r.position = pos
        if r.played == 0:
            r.qualification_status = None
        elif pos <= qualify_cutoff:
            r.qualification_status = "QUALIFIED"
        else:
            r.qualification_status = "ELIMINATED"

    db.flush()
    return rows


def recalculate_player_statistics(db: Session, tournament_id: uuid.UUID) -> None:
    players = db.query(Player).filter(Player.tournament_id == tournament_id).all()
    stat_map: dict[uuid.UUID, PlayerStatistic] = {}
    for p in players:
        st = db.query(PlayerStatistic).filter(PlayerStatistic.player_id == p.id).first()
        if not st:
            st = PlayerStatistic(tournament_id=tournament_id, player_id=p.id)
            db.add(st)
        st.matches_played = 0
        st.goals = 0
        st.assists = 0
        st.yellow_cards = 0
        st.red_cards = 0
        st.clean_sheets = 0
        st.saves = 0
        st.motm_awards = 0
        st.penalties_scored = 0
        st.own_goals = 0
        st.rating_points = 0.0
        stat_map[p.id] = st

    completed_matches = db.query(Match).filter(Match.tournament_id == tournament_id, Match.status == "COMPLETED").all()
    for m in completed_matches:
        if m.motm_player_id and m.motm_player_id in stat_map:
            stat_map[m.motm_player_id].motm_awards += 1
            stat_map[m.motm_player_id].rating_points += 5.0

        # Track clean sheets for GKs of teams with 0 goals conceded
        for team_id, conceded in ((m.home_team_id, m.away_score), (m.away_team_id, m.home_score)):
            if not team_id:
                continue
            team_players = [p for p in players if p.current_team_id == team_id]
            for tp in team_players:
                if tp.id in stat_map:
                    stat_map[tp.id].matches_played += 1
                    if tp.position == "GK" and conceded == 0:
                        stat_map[tp.id].clean_sheets += 1
                        stat_map[tp.id].rating_points += 3.0

        events = db.query(MatchEvent).filter(MatchEvent.match_id == m.id).all()
        for ev in events:
            if ev.player_id and ev.player_id in stat_map:
                st = stat_map[ev.player_id]
                if ev.event_type == "GOAL":
                    st.goals += 1
                    st.rating_points += 4.0
                elif ev.event_type == "PENALTY":
                    st.goals += 1
                    st.penalties_scored += 1
                    st.rating_points += 3.5
                elif ev.event_type == "OWN_GOAL":
                    st.own_goals += 1
                    st.rating_points -= 2.0
                elif ev.event_type == "YELLOW_CARD":
                    st.yellow_cards += 1
                    st.rating_points -= 0.5
                elif ev.event_type == "RED_CARD":
                    st.red_cards += 1
                    st.rating_points -= 2.0
                elif ev.event_type == "SAVE":
                    st.saves += 1
                    st.rating_points += 1.0
                elif ev.event_type == "MOTM":
                    st.motm_awards += 1
                    st.rating_points += 5.0
            if ev.assist_player_id and ev.assist_player_id in stat_map and ev.event_type in {"GOAL", "PENALTY"}:
                stat_map[ev.assist_player_id].assists += 1
                stat_map[ev.assist_player_id].rating_points += 2.5

    db.flush()
