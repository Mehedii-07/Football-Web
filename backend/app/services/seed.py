from datetime import date, timedelta
import uuid
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.security import hash_password, verify_password
from app.models.auth_audit import Notification, Permission, Role, User, ActivityLog
from app.models.tournament import Group, Team, TeamSquad, Tournament, TournamentTeam
from app.models.player import Player, PlayerStatistic
from app.models.auction import Auction, AuctionPlayer
from app.models.match import Match, Standing


ROLE_DEFS = {
    "SUPER_ADMIN": ("Super Admin", "Full platform governance across all tournaments, auctions, users, and settings."),
    "TOURNAMENT_ADMIN": ("Tournament Admin", "Manages assigned tournaments, players, live auctions, and match operations."),
    "TEAM_MANAGER": ("Team Captain", "Team Captain who bids for their team in live auctions and views team squads."),
    "PUBLIC_VIEWER": ("Spectator", "Read-only spectator access to cards, teams, point table, and live auction display."),
}

PERMISSION_CODES = [
    "tournament:manage",
    "player:manage",
    "card:generate",
    "auction:control",
    "auction:bid",
    "team:manage",
    "squad:manage",
    "match:manage",
    "report:export",
    "user:manage",
    "public:view",
]

ROLE_PERM_MAP = {
    "SUPER_ADMIN": PERMISSION_CODES,
    "TOURNAMENT_ADMIN": [
        "tournament:manage",
        "player:manage",
        "card:generate",
        "auction:control",
        "team:manage",
        "match:manage",
        "report:export",
        "public:view",
    ],
    "TEAM_MANAGER": ["auction:bid", "squad:manage", "public:view"],
    "PUBLIC_VIEWER": ["public:view"],
}


def ensure_roles_and_permissions(db: Session) -> dict[str, Role]:
    existing_roles = {r.name: r for r in db.query(Role).all()}
    if len(existing_roles) == len(ROLE_DEFS):
        return existing_roles

    perms: dict[str, Permission] = {}
    for code in PERMISSION_CODES:
        p = db.query(Permission).filter(Permission.code == code).first()
        if not p:
            p = Permission(code=code, description=f"Permission for {code}")
            db.add(p)
            db.flush()
        perms[code] = p

    roles: dict[str, Role] = {}
    for r_name, (display_name, desc) in ROLE_DEFS.items():
        r = db.query(Role).filter(Role.name == r_name).first()
        if not r:
            r = Role(name=r_name, display_name=display_name, description=desc)
            db.add(r)
            db.flush()
        r.permissions = [perms[c] for c in ROLE_PERM_MAP[r_name]]
        roles[r_name] = r

    db.commit()
    return roles


def ensure_primary_admin(db: Session) -> User:
    roles = ensure_roles_and_permissions(db)
    admin_user = (
        db.query(User)
        .filter(
            (func.lower(User.username) == settings.ADMIN_USERNAME.lower())
            | (func.lower(User.email) == settings.ADMIN_EMAIL.lower())
        )
        .first()
    )
    if not admin_user:
        admin_user = User(
            email=settings.ADMIN_EMAIL,
            username=settings.ADMIN_USERNAME,
            full_name="Arena Admin",
            hashed_password=hash_password(settings.ADMIN_PASSWORD),
            role_id=roles["SUPER_ADMIN"].id,
            is_active=True,
        )
        db.add(admin_user)
        db.commit()
        db.refresh(admin_user)
    elif (
        admin_user.role_id != roles["SUPER_ADMIN"].id
        or not admin_user.is_active
        or not verify_password(settings.ADMIN_PASSWORD, admin_user.hashed_password)
    ):
        admin_user.username = settings.ADMIN_USERNAME
        admin_user.email = settings.ADMIN_EMAIL
        admin_user.role_id = roles["SUPER_ADMIN"].id
        admin_user.hashed_password = hash_password(settings.ADMIN_PASSWORD)
        admin_user.is_active = True
        db.commit()
        db.refresh(admin_user)
    return admin_user


def seed_demo_data(db: Session) -> None:
    roles = ensure_roles_and_permissions(db)

    if db.query(Tournament).count() > 0:
        ensure_primary_admin(db)
        return

    # Single Primary Admin (owns full control over all tournaments, auctions, matches, users)
    t_admin = ensure_primary_admin(db)

    # Secondary accounts kept for RBAC verification & team-manager ownership mapping
    super_admin = User(
        email="superadmin@footballarena.io",
        username="superadmin",
        full_name="Alex Ferguson",
        hashed_password=hash_password(settings.ADMIN_PASSWORD),
        role_id=roles["SUPER_ADMIN"].id,
    )
    mgr_1 = User(
        email="manager.apex@footballarena.io",
        username="mgr_apex",
        full_name="Pep Guardiola",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_2 = User(
        email="manager.titans@footballarena.io",
        username="mgr_titans",
        full_name="Jurgen Klopp",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_3 = User(
        email="manager.royals@footballarena.io",
        username="mgr_royals",
        full_name="Carlo Ancelotti",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_4 = User(
        email="manager.united@footballarena.io",
        username="mgr_united",
        full_name="Mikel Arteta",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_5 = User(
        email="captain.nova@footballarena.io",
        username="cap_nova",
        full_name="Diego Costa",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_6 = User(
        email="captain.vanguard@footballarena.io",
        username="cap_vanguard",
        full_name="Thomas Muller",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_7 = User(
        email="captain.dhaka@footballarena.io",
        username="cap_dhaka",
        full_name="Jamal Bhuyan",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    mgr_8 = User(
        email="captain.bengal@footballarena.io",
        username="cap_bengal",
        full_name="Rakib Hossain",
        hashed_password=hash_password("Manager#2026"),
        role_id=roles["TEAM_MANAGER"].id,
    )
    viewer = User(
        email="viewer@footballarena.io",
        username="viewer",
        full_name="Elena Rostova",
        hashed_password=hash_password("Viewer#2026"),
        role_id=roles["PUBLIC_VIEWER"].id,
    )
    db.add_all([super_admin, mgr_1, mgr_2, mgr_3, mgr_4, mgr_5, mgr_6, mgr_7, mgr_8, viewer])
    db.flush()

    # Primary Tournament (8 teams, 6 members per team)
    today = date.today()
    tournament = Tournament(
        name="BD United Champions Cup 2026",
        description="Premier 8-team franchise football league featuring 6-member squads, live captain auctions, Ultimate Team cards, and knockout finals.",
        start_date=today - timedelta(days=5),
        end_date=today + timedelta(days=30),
        venue="National Arena Stadium",
        number_of_teams=8,
        squad_size=6,
        format="LEAGUE_KNOCKOUT",
        auction_budget=10000000.00,
        status="LIVE",
        head_to_head_tiebreaker=True,
        rules_config={
            "enable_category_budget_cap": True,
            "category_a_share_percent": 33.3333,
            "category_bcd_share_percent": 66.6667,
        },
    )
    db.add(tournament)
    db.flush()
    t_admin.assigned_tournament_id = tournament.id

    group_a = Group(tournament_id=tournament.id, name="Group A", display_order=1)
    group_b = Group(tournament_id=tournament.id, name="Group B", display_order=2)
    db.add_all([group_a, group_b])
    db.flush()

    # 8 Franchise Teams with Captains
    team_specs = [
        ("Apex FC", "APX", "#10b981", "#0f172a", "Apex Holdings", "Pep Guardiola", mgr_1.id, "4-3-3", group_a.id),
        ("Metro Titans", "MTT", "#f59e0b", "#1e293b", "Titan Sports", "Jurgen Klopp", mgr_2.id, "4-2-3-1", group_a.id),
        ("Royal Strikers", "RST", "#3b82f6", "#090d16", "Royal Group", "Carlo Ancelotti", mgr_3.id, "4-3-3", group_a.id),
        ("BD United", "BDU", "#22c55e", "#064e3b", "United Ventures", "Mikel Arteta", mgr_4.id, "3-5-2", group_a.id),
        ("Nova Athletics", "NVA", "#a855f7", "#1e1b4b", "Nova Corp", "Diego Costa", mgr_5.id, "4-4-2", group_b.id),
        ("Vanguard XI", "VGX", "#ef4444", "#450a0a", "Vanguard Capital", "Thomas Muller", mgr_6.id, "4-3-3", group_b.id),
        ("Dhaka Dynamos", "DHD", "#06b6d4", "#083344", "Dhaka Sports", "Jamal Bhuyan", mgr_7.id, "4-3-3", group_b.id),
        ("Bengal Warriors", "BGW", "#f97316", "#431407", "Bengal Group", "Rakib Hossain", mgr_8.id, "4-2-3-1", group_b.id),
    ]
    teams: list[Team] = []
    for name, short, c1, c2, owner, cap, m_id, form, grp_id in team_specs:
        tm = Team(
            name=name,
            short_name=short,
            primary_color=c1,
            secondary_color=c2,
            owner_name=owner,
            captain_name=cap,
            manager_id=m_id,
            formation=form,
        )
        db.add(tm)
        db.flush()
        teams.append(tm)
        tt = TournamentTeam(
            tournament_id=tournament.id,
            team_id=tm.id,
            group_id=grp_id,
            initial_budget=10000000.00,
            remaining_budget=10000000.00,
            total_spent=0.00,
            squad_limit=tournament.squad_size,
        )
        db.add(tt)
        st = Standing(
            tournament_id=tournament.id,
            group_id=grp_id,
            team_id=tm.id,
            position=len(teams),
        )
        db.add(st)
    db.flush()

    # Sample Players (18 diverse positions & categories)
    player_specs = [
        ("FA-1001", "Kylian Moreau", "France", "ST", 9, "SPECIAL", 1200000, 93, "Right", 97, 91, 83, 94, 42, 79),
        ("FA-1002", "Mateo Alvarez", "Argentina", "CAM", 10, "CATEGORY_A", 950000, 90, "Left", 86, 87, 91, 92, 55, 74),
        ("FA-1003", "Tariq Al-Mansoor", "Morocco", "RW", 7, "CATEGORY_A", 850000, 88, "Left", 92, 83, 85, 90, 48, 72),
        ("FA-1004", "Lucas Lindqvist", "Sweden", "CB", 4, "CATEGORY_A", 800000, 87, "Right", 76, 52, 78, 73, 89, 88),
        ("FA-1005", "Diogo Ferreira", "Portugal", "GK", 1, "CATEGORY_A", 750000, 88, "Right", 54, 40, 79, 62, 86, 85),
        ("FA-1006", "Jamal Chowdhury", "Bangladesh", "CM", 8, "SPECIAL", 700000, 86, "Right", 82, 79, 88, 86, 75, 80),
        ("FA-1007", "Marcus Vance Jr", "England", "LW", 11, "CATEGORY_B", 550000, 84, "Right", 89, 80, 79, 86, 44, 73),
        ("FA-1008", "Kenji Takahashi", "Japan", "CDM", 6, "CATEGORY_B", 500000, 83, "Right", 77, 68, 84, 81, 83, 82),
        ("FA-1009", "Rafael Santos", "Brazil", "LB", 3, "CATEGORY_B", 480000, 82, "Left", 87, 65, 79, 82, 79, 77),
        ("FA-1010", "Achraf Benali", "Algeria", "RB", 2, "CATEGORY_B", 480000, 82, "Right", 88, 63, 78, 81, 78, 79),
        ("FA-1011", "Viktor Kovacs", "Hungary", "ST", 19, "CATEGORY_C", 320000, 79, "Right", 80, 81, 70, 76, 39, 84),
        ("FA-1012", "Soren Jensen", "Denmark", "CB", 5, "CATEGORY_C", 300000, 78, "Left", 70, 48, 72, 68, 81, 83),
        ("FA-1013", "Tariq Hossain", "Bangladesh", "CM", 14, "CATEGORY_C", 280000, 77, "Right", 75, 72, 79, 78, 70, 74),
        ("FA-1014", "Emiliano Cruz", "Uruguay", "GK", 23, "CATEGORY_C", 260000, 78, "Right", 49, 36, 72, 55, 78, 81),
        ("FA-1015", "Noah Okafor", "Nigeria", "CDM", 16, "CATEGORY_D", 180000, 75, "Right", 76, 61, 73, 72, 76, 82),
        ("FA-1016", "Liam O'Connor", "Ireland", "CAM", 20, "CATEGORY_D", 175000, 74, "Left", 74, 73, 77, 76, 52, 69),
        ("FA-1017", "Arif Mahmud", "Bangladesh", "RW", 17, "CATEGORY_D", 150000, 74, "Left", 84, 70, 71, 78, 40, 66),
        ("FA-1018", "Diego Morales", "Colombia", "CB", 15, "CATEGORY_D", 150000, 73, "Right", 72, 46, 68, 66, 76, 80),
    ]

    players: list[Player] = []
    for idx, (code, name, nat, pos, jersey, cat, bp, ovr, foot, pac, sho, pas, dri, dfn, phy) in enumerate(player_specs):
        p = Player(
            tournament_id=tournament.id,
            player_code=code,
            full_name=name,
            nationality=nat,
            position=pos,
            preferred_position=pos,
            jersey_number=jersey,
            category=cat,
            base_price=float(bp),
            overall_rating=ovr,
            playing_foot=foot,
            previous_team="Free Agent Pool",
            description=f"Dynamic {pos} prospect rated {ovr} OVR in {cat.replace('_', ' ').title()}.",
            availability_status="AVAILABLE",
            pace=pac,
            shooting=sho,
            passing=pas,
            dribbling=dri,
            defending=dfn,
            physical=phy,
        )
        db.add(p)
        db.flush()
        players.append(p)
        db.add(PlayerStatistic(tournament_id=tournament.id, player_id=p.id))

    # Assign 8 initial captain/marquee players (1 per team) so squads & budgets show realistic state,
    # while leaving 10 players AVAILABLE in the auction pool!
    for i in range(8):
        tm = teams[i]
        pl = players[i + 6]  # pick players 6..13
        price = float(pl.base_price) + 150000.0
        pl.availability_status = "SOLD"
        pl.sold_price = price
        pl.current_team_id = tm.id
        tt = db.query(TournamentTeam).filter(
            TournamentTeam.tournament_id == tournament.id,
            TournamentTeam.team_id == tm.id,
        ).first()
        if tt:
            tt.total_spent = float(tt.total_spent) + price
            tt.remaining_budget = float(tt.initial_budget) - float(tt.total_spent)
        db.add(TeamSquad(
            tournament_id=tournament.id,
            team_id=tm.id,
            player_id=pl.id,
            purchase_price=price,
            assigned_slot=pl.position,
            is_starter=True,
        ))

    # Create a Live Auction with remaining available players queued
    auction = Auction(
        tournament_id=tournament.id,
        title="Season 2026 Mega Player Auction",
        status="SCHEDULED",
        min_bid_increment=50000.00,
        countdown_seconds=30,
        auto_next_player=False,
    )
    db.add(auction)
    db.flush()

    cat_order = {"SPECIAL": 0, "CATEGORY_A": 1, "CATEGORY_B": 2, "CATEGORY_C": 3, "CATEGORY_D": 4}
    avail = [pl for pl in players if pl.availability_status == "AVAILABLE"]
    avail.sort(key=lambda pl: (cat_order.get(pl.category, 9), -pl.overall_rating))
    for lot, pl in enumerate(avail, start=1):
        db.add(AuctionPlayer(
            auction_id=auction.id,
            player_id=pl.id,
            lot_order=lot,
            status="QUEUED",
            base_price=float(pl.base_price),
        ))

    # Generate initial Round-1 & Round-2 sample fixtures (2 completed, 2 upcoming)
    m1 = Match(
        tournament_id=tournament.id,
        group_id=group_a.id,
        home_team_id=teams[0].id,
        away_team_id=teams[1].id,
        stage="LEAGUE",
        round_number=1,
        match_number=1,
        match_date=today - timedelta(days=2),
        kickoff_time="19:00",
        venue="National Arena Stadium",
        referee="Pierluigi Collina",
        status="COMPLETED",
        home_score=3,
        away_score=1,
        minute_elapsed=90,
        winner_team_id=teams[0].id,
    )
    m2 = Match(
        tournament_id=tournament.id,
        group_id=group_b.id,
        home_team_id=teams[3].id,
        away_team_id=teams[4].id,
        stage="LEAGUE",
        round_number=1,
        match_number=2,
        match_date=today - timedelta(days=1),
        kickoff_time="20:30",
        venue="National Arena Stadium",
        referee="Howard Webb",
        status="COMPLETED",
        home_score=2,
        away_score=2,
        minute_elapsed=90,
    )
    m3 = Match(
        tournament_id=tournament.id,
        group_id=group_a.id,
        home_team_id=teams[2].id,
        away_team_id=teams[0].id,
        stage="LEAGUE",
        round_number=2,
        match_number=3,
        match_date=today + timedelta(days=1),
        kickoff_time="18:30",
        venue="National Arena Stadium",
        referee="Anthony Taylor",
        status="SCHEDULED",
    )
    m4 = Match(
        tournament_id=tournament.id,
        group_id=group_b.id,
        home_team_id=teams[5].id,
        away_team_id=teams[3].id,
        stage="LEAGUE",
        round_number=2,
        match_number=4,
        match_date=today + timedelta(days=2),
        kickoff_time="21:00",
        venue="National Arena Stadium",
        referee="Felix Brych",
        status="SCHEDULED",
    )
    db.add_all([m1, m2, m3, m4])
    db.flush()

    # Activity & Notifications
    db.add(ActivityLog(
        tournament_id=tournament.id,
        actor_id=super_admin.id,
        actor_name=super_admin.full_name,
        action="TOURNAMENT_INITIALIZED",
        entity_type="Tournament",
        entity_id=str(tournament.id),
        summary="Initialized BD United Champions Cup 2026 with 6 franchise teams and 18 registered players.",
    ))
    db.add(Notification(
        tournament_id=tournament.id,
        event_type="TOURNAMENT_UPDATE",
        title="Season 2026 Mega Auction Ready",
        message="12 marquee players are queued in the live auction room. Managers can review player cards now.",
    ))
    db.commit()
