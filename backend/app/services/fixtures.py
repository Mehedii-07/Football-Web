from datetime import date, timedelta
import uuid
from sqlalchemy.orm import Session
from app.models.match import Match, Standing, TournamentBracket
from app.models.tournament import Group, Tournament, TournamentTeam


def _round_robin_pairs(team_ids: list[uuid.UUID], double_round: bool = False) -> list[list[tuple[uuid.UUID, uuid.UUID]]]:
    teams = list(team_ids)
    if len(teams) < 2:
        return []
    if len(teams) % 2 == 1:
        teams.append(None)  # bye
    n = len(teams)
    rounds = []
    for r in range(n - 1):
        pairs = []
        for i in range(n // 2):
            t1 = teams[i]
            t2 = teams[n - 1 - i]
            if t1 is not None and t2 is not None:
                pairs.append((t1, t2) if r % 2 == 0 else (t2, t1))
        rounds.append(pairs)
        teams = [teams[0]] + [teams[-1]] + teams[1:-1]

    if double_round:
        second_leg = [[(b, a) for (a, b) in rnd] for rnd in rounds]
        rounds.extend(second_leg)
    return rounds


def generate_fixtures(
    db: Session,
    tournament: Tournament,
    mode: str = "AUTO",
    start_date: date | None = None,
    days_between_rounds: int = 2,
    double_round_robin: bool = False,
) -> list[Match]:
    effective_mode = mode if mode != "AUTO" else tournament.format
    base_date = start_date or tournament.start_date
    enrolled = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament.id).all()
    if len(enrolled) < 2:
        return []

    existing_max = (
        db.query(Match)
        .filter(Match.tournament_id == tournament.id)
        .order_by(Match.match_number.desc())
        .first()
    )
    next_match_num = (existing_max.match_number + 1) if existing_max else 1
    created: list[Match] = []

    if effective_mode in {"GROUP_KNOCKOUT", "GROUP"}:
        groups = db.query(Group).filter(Group.tournament_id == tournament.id).order_by(Group.display_order).all()
        if not groups:
            g_a = Group(tournament_id=tournament.id, name="Group A", display_order=1)
            g_b = Group(tournament_id=tournament.id, name="Group B", display_order=2)
            db.add_all([g_a, g_b])
            db.flush()
            groups = [g_a, g_b]
            for idx, tt in enumerate(enrolled):
                tt.group_id = groups[idx % 2].id

        for grp in groups:
            grp_teams = [tt.team_id for tt in enrolled if tt.group_id == grp.id]
            rounds = _round_robin_pairs(grp_teams, double_round=double_round_robin)
            for r_idx, pairs in enumerate(rounds, start=1):
                m_date = base_date + timedelta(days=(r_idx - 1) * days_between_rounds)
                for h_id, a_id in pairs:
                    m = Match(
                        tournament_id=tournament.id,
                        group_id=grp.id,
                        home_team_id=h_id,
                        away_team_id=a_id,
                        stage="GROUP",
                        round_number=r_idx,
                        match_number=next_match_num,
                        match_date=m_date,
                        kickoff_time="19:00",
                        venue=tournament.venue,
                        status="SCHEDULED",
                    )
                    db.add(m)
                    created.append(m)
                    next_match_num += 1
    elif effective_mode == "KNOCKOUT":
        team_ids = [tt.team_id for tt in enrolled]
        created.extend(_create_knockout_tree(db, tournament, team_ids, base_date, next_match_num))
    else:
        # LEAGUE or LEAGUE_KNOCKOUT league phase
        team_ids = [tt.team_id for tt in enrolled]
        rounds = _round_robin_pairs(team_ids, double_round=double_round_robin)
        for r_idx, pairs in enumerate(rounds, start=1):
            m_date = base_date + timedelta(days=(r_idx - 1) * days_between_rounds)
            for slot_idx, (h_id, a_id) in enumerate(pairs):
                m = Match(
                    tournament_id=tournament.id,
                    home_team_id=h_id,
                    away_team_id=a_id,
                    stage="LEAGUE",
                    round_number=r_idx,
                    match_number=next_match_num,
                    match_date=m_date,
                    kickoff_time="18:30" if slot_idx % 2 == 0 else "20:30",
                    venue=tournament.venue,
                    status="SCHEDULED",
                )
                db.add(m)
                created.append(m)
                next_match_num += 1

    db.flush()
    return created


def _create_knockout_tree(
    db: Session,
    tournament: Tournament,
    seeded_team_ids: list[uuid.UUID],
    base_date: date,
    start_match_num: int,
) -> list[Match]:
    # Clear old brackets if regenerating
    db.query(TournamentBracket).filter(TournamentBracket.tournament_id == tournament.id).delete()
    db.flush()

    created_matches: list[Match] = []
    m_num = start_match_num
    n = len(seeded_team_ids)

    # Support 4+ teams (Semis -> Final + 3rd Place, or Quarters -> Semis -> Final + 3rd Place)
    if n >= 8:
        qf_pairs = [(seeded_team_ids[0], seeded_team_ids[7]), (seeded_team_ids[3], seeded_team_ids[4]),
                    (seeded_team_ids[1], seeded_team_ids[6]), (seeded_team_ids[2], seeded_team_ids[5])]
        final_match = Match(
            tournament_id=tournament.id, stage="FINAL", round_number=3, match_number=m_num + 7,
            match_date=base_date + timedelta(days=6), kickoff_time="21:00", venue=tournament.venue, status="SCHEDULED",
        )
        third_match = Match(
            tournament_id=tournament.id, stage="THIRD_PLACE", round_number=3, match_number=m_num + 6,
            match_date=base_date + timedelta(days=5), kickoff_time="18:00", venue=tournament.venue, status="SCHEDULED",
        )
        sf1_match = Match(
            tournament_id=tournament.id, stage="SEMI_FINAL", round_number=2, match_number=m_num + 4,
            match_date=base_date + timedelta(days=3), kickoff_time="18:30", venue=tournament.venue, status="SCHEDULED",
        )
        sf2_match = Match(
            tournament_id=tournament.id, stage="SEMI_FINAL", round_number=2, match_number=m_num + 5,
            match_date=base_date + timedelta(days=3), kickoff_time="21:00", venue=tournament.venue, status="SCHEDULED",
        )
        db.add_all([final_match, third_match, sf1_match, sf2_match])
        db.flush()

        b_final = TournamentBracket(
            tournament_id=tournament.id, round_name="FINAL", round_order=3, slot_number=1,
            match_id=final_match.id, home_seed_label="Winner SF1", away_seed_label="Winner SF2",
        )
        b_third = TournamentBracket(
            tournament_id=tournament.id, round_name="THIRD_PLACE", round_order=3, slot_number=2,
            match_id=third_match.id, home_seed_label="Loser SF1", away_seed_label="Loser SF2",
        )
        db.add_all([b_final, b_third])
        db.flush()

        b_sf1 = TournamentBracket(
            tournament_id=tournament.id, round_name="SEMI_FINAL", round_order=2, slot_number=1,
            match_id=sf1_match.id, next_bracket_id=b_final.id, home_seed_label="Winner QF1", away_seed_label="Winner QF2",
        )
        b_sf2 = TournamentBracket(
            tournament_id=tournament.id, round_name="SEMI_FINAL", round_order=2, slot_number=2,
            match_id=sf2_match.id, next_bracket_id=b_final.id, home_seed_label="Winner QF3", away_seed_label="Winner QF4",
        )
        db.add_all([b_sf1, b_sf2])
        db.flush()

        for idx, (h_id, a_id) in enumerate(qf_pairs, start=1):
            qm = Match(
                tournament_id=tournament.id, home_team_id=h_id, away_team_id=a_id,
                stage="QUARTER_FINAL", round_number=1, match_number=m_num + idx - 1,
                match_date=base_date, kickoff_time="18:00" if idx <= 2 else "20:30",
                venue=tournament.venue, status="SCHEDULED",
            )
            db.add(qm)
            db.flush()
            created_matches.append(qm)
            db.add(TournamentBracket(
                tournament_id=tournament.id, round_name="QUARTER_FINAL", round_order=1, slot_number=idx,
                match_id=qm.id, home_team_id=h_id, away_team_id=a_id,
                next_bracket_id=b_sf1.id if idx <= 2 else b_sf2.id,
                home_seed_label=f"Seed {idx}", away_seed_label=f"Seed {9 - idx}",
            ))
        created_matches.extend([sf1_match, sf2_match, third_match, final_match])
    else:
        # 4-team Semi-Finals + Third Place + Final
        top4 = seeded_team_ids[:4]
        while len(top4) < 4:
            top4.append(seeded_team_ids[0])
        sf_pairs = [(top4[0], top4[3]), (top4[1], top4[2])]
        final_match = Match(
            tournament_id=tournament.id, stage="FINAL", round_number=2, match_number=m_num + 3,
            match_date=base_date + timedelta(days=4), kickoff_time="21:00", venue=tournament.venue, status="SCHEDULED",
        )
        third_match = Match(
            tournament_id=tournament.id, stage="THIRD_PLACE", round_number=2, match_number=m_num + 2,
            match_date=base_date + timedelta(days=3), kickoff_time="18:00", venue=tournament.venue, status="SCHEDULED",
        )
        db.add_all([final_match, third_match])
        db.flush()
        b_final = TournamentBracket(
            tournament_id=tournament.id, round_name="FINAL", round_order=2, slot_number=1,
            match_id=final_match.id, home_seed_label="Winner SF1", away_seed_label="Winner SF2",
        )
        b_third = TournamentBracket(
            tournament_id=tournament.id, round_name="THIRD_PLACE", round_order=2, slot_number=2,
            match_id=third_match.id, home_seed_label="Loser SF1", away_seed_label="Loser SF2",
        )
        db.add_all([b_final, b_third])
        db.flush()
        for idx, (h_id, a_id) in enumerate(sf_pairs, start=1):
            sm = Match(
                tournament_id=tournament.id, home_team_id=h_id, away_team_id=a_id,
                stage="SEMI_FINAL", round_number=1, match_number=m_num + idx - 1,
                match_date=base_date, kickoff_time="18:30" if idx == 1 else "21:00",
                venue=tournament.venue, status="SCHEDULED",
            )
            db.add(sm)
            db.flush()
            created_matches.append(sm)
            db.add(TournamentBracket(
                tournament_id=tournament.id, round_name="SEMI_FINAL", round_order=1, slot_number=idx,
                match_id=sm.id, home_team_id=h_id, away_team_id=a_id,
                next_bracket_id=b_final.id,
                home_seed_label=f"Seed #{idx}", away_seed_label=f"Seed #{5 - idx}",
            ))
        created_matches.extend([third_match, final_match])

    db.flush()
    return created_matches


def generate_knockout_from_standings(db: Session, tournament: Tournament) -> list[TournamentBracket]:
    standings = (
        db.query(Standing)
        .filter(Standing.tournament_id == tournament.id)
        .order_by(Standing.position.asc())
        .all()
    )
    if len(standings) < 4:
        enrolled = db.query(TournamentTeam).filter(TournamentTeam.tournament_id == tournament.id).all()
        seeded_ids = [e.team_id for e in enrolled]
    else:
        seeded_ids = [s.team_id for s in standings]

    existing_max = (
        db.query(Match)
        .filter(Match.tournament_id == tournament.id)
        .order_by(Match.match_number.desc())
        .first()
    )
    next_num = (existing_max.match_number + 1) if existing_max else 1
    _create_knockout_tree(db, tournament, seeded_ids, date.today() + timedelta(days=1), next_num)
    return (
        db.query(TournamentBracket)
        .filter(TournamentBracket.tournament_id == tournament.id)
        .order_by(TournamentBracket.round_order.asc(), TournamentBracket.slot_number.asc())
        .all()
    )


def advance_knockout_winner(db: Session, match: Match) -> None:
    bracket = db.query(TournamentBracket).filter(TournamentBracket.match_id == match.id).first()
    if not bracket:
        return

    winner_id = match.winner_team_id
    if not winner_id:
        if match.home_score > match.away_score:
            winner_id = match.home_team_id
        elif match.away_score > match.home_score:
            winner_id = match.away_team_id
        elif match.home_penalties is not None and match.away_penalties is not None:
            winner_id = match.home_team_id if match.home_penalties >= match.away_penalties else match.away_team_id

    if not winner_id:
        return

    loser_id = match.away_team_id if winner_id == match.home_team_id else match.home_team_id
    bracket.winner_team_id = winner_id
    match.winner_team_id = winner_id

    # Advance winner into next_bracket
    if bracket.next_bracket_id:
        nxt = db.query(TournamentBracket).filter(TournamentBracket.id == bracket.next_bracket_id).first()
        if nxt:
            if bracket.slot_number % 2 == 1:
                nxt.home_team_id = winner_id
            else:
                nxt.away_team_id = winner_id
            if nxt.match_id:
                nxt_match = db.query(Match).filter(Match.id == nxt.match_id).first()
                if nxt_match:
                    if bracket.slot_number % 2 == 1:
                        nxt_match.home_team_id = winner_id
                    else:
                        nxt_match.away_team_id = winner_id

    # If Semi-Final, also populate Third-Place match with losers
    if bracket.round_name == "SEMI_FINAL" and loser_id:
        third = (
            db.query(TournamentBracket)
            .filter(TournamentBracket.tournament_id == match.tournament_id, TournamentBracket.round_name == "THIRD_PLACE")
            .first()
        )
        if third:
            if bracket.slot_number % 2 == 1:
                third.home_team_id = loser_id
            else:
                third.away_team_id = loser_id
            if third.match_id:
                tm = db.query(Match).filter(Match.id == third.match_id).first()
                if tm:
                    if bracket.slot_number % 2 == 1:
                        tm.home_team_id = loser_id
                    else:
                        tm.away_team_id = loser_id

    db.flush()
