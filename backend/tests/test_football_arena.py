import os
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

_test_db = Path(__file__).resolve().parent.parent / "test_football_arena.db"
if _test_db.exists():
    _test_db.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_test_db.as_posix()}"
os.environ["AUTO_SEED_DEMO"] = "true"

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    if _test_db.exists():
        try:
            _test_db.unlink()
        except Exception:
            pass


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_auth_roles_and_rbac(client: TestClient):
    # Primary fixed admin uses User ID '1234' and Password '1234'
    admin_by_id = _login(client, "1234", "1234")
    assert admin_by_id
    super_token = _login(client, "1234@footballarena.io", "1234")
    viewer_token = _login(client, "viewer@footballarena.io", "Viewer#2026")

    # Viewer cannot create a tournament
    res = client.post(
        "/api/v1/tournaments",
        headers={"Authorization": f"Bearer {viewer_token}"},
        json={
            "name": "Unauthorized Cup",
            "start_date": "2026-06-01",
            "end_date": "2026-06-20",
            "venue": "Test Venue",
        },
    )
    assert res.status_code == 403

    # Super Admin can read users
    res_users = client.get("/api/v1/users", headers={"Authorization": f"Bearer {super_token}"})
    assert res_users.status_code == 200
    assert len(res_users.json()) >= 5


def test_player_card_generation_and_download(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    tournaments = client.get("/api/v1/tournaments").json()
    t_id = tournaments[0]["id"]

    # Create a Special Category player and verify automatic Legendary card generation
    res = client.post(
        "/api/v1/players",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "tournament_id": t_id,
            "full_name": "Zinedine Test",
            "nationality": "France",
            "position": "CAM",
            "jersey_number": 5,
            "category": "SPECIAL",
            "base_price": 1500000,
            "overall_rating": 94,
            "playing_foot": "Right",
            "pace": 84,
            "shooting": 88,
            "passing": 95,
            "dribbling": 96,
            "defending": 72,
            "physical": 80,
        },
    )
    assert res.status_code == 201, res.text
    player = res.json()
    assert player["latest_card"] is not None
    assert player["latest_card"]["template_tier"] == "LEGENDARY"

    # Download PNG and PDF
    png = client.get(f"/api/v1/cards/{player['id']}/download?fmt=png")
    assert png.status_code == 200
    assert png.headers["content-type"] == "image/png"
    assert len(png.content) > 5000

    pdf = client.get(f"/api/v1/cards/{player['id']}/download?fmt=pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")


def test_auction_bidding_budget_deduction_and_undo(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    viewer_token = _login(client, "viewer@footballarena.io", "Viewer#2026")

    auctions = client.get("/api/v1/auctions").json()
    assert len(auctions) >= 1
    auction = auctions[0]
    a_id = auction["id"]
    teams = auction["teams"]
    apex = next(t for t in teams if t["short_name"] == "APX")
    titans = next(t for t in teams if t["short_name"] == "MTT")
    apex_initial_rem = apex["remaining_budget"]

    # Start a lot first
    lot_res = client.post(
        f"/api/v1/auctions/{a_id}/start-lot",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={},
    )
    assert lot_res.status_code == 200, lot_res.text
    snap = lot_res.json()
    lot_player = snap["current_lot"]["player"]
    base_price = snap["current_lot"]["base_price"]

    # Spectator/Viewer cannot place bids (strictly view-only)
    spectator_bid = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {viewer_token}"},
        json={"team_id": apex["team_id"], "amount": base_price},
    )
    assert spectator_bid.status_code == 403

    # Exceeding budget blocked
    over_bid = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"team_id": apex["team_id"], "amount": apex_initial_rem + 1000000},
    )
    assert over_bid.status_code == 400

    # Valid bids by Apex and Titans, then Apex wins & automatically moves to top of teams list
    b1 = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"team_id": apex["team_id"], "amount": base_price},
    )
    assert b1.status_code == 200
    assert b1.json()["teams"][0]["team_id"] == apex["team_id"]
    assert b1.json()["teams"][0]["is_highest_bidder"] is True

    b2 = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"team_id": titans["team_id"], "amount": base_price + 50000},
    )
    assert b2.status_code == 200
    assert b2.json()["teams"][0]["team_id"] == titans["team_id"]

    # Bidding continues after highest bid
    winning_amount = base_price + 150000
    b3 = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"team_id": apex["team_id"], "amount": winning_amount},
    )
    assert b3.status_code == 200
    assert b3.json()["teams"][0]["team_id"] == apex["team_id"]
    assert b3.json()["recent_bids"][0]["amount"] == winning_amount

    # Mark SOLD
    sold_res = client.post(
        f"/api/v1/auctions/{a_id}/sell",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert sold_res.status_code == 200, sold_res.text
    after_snap = sold_res.json()
    apex_after = next(t for t in after_snap["teams"] if t["team_id"] == apex["team_id"])
    assert apex_after["remaining_budget"] == pytest.approx(apex_initial_rem - winning_amount)
    assert apex_after["squad_count"] == apex["squad_count"] + 1

    # Verify player assigned
    pl_detail = client.get(f"/api/v1/players/{lot_player['id']}").json()
    assert pl_detail["availability_status"] == "SOLD"
    assert pl_detail["current_team_id"] == apex["team_id"]

    # Verify team individual history & custom squad size entry
    team_detail = client.get(f"/api/v1/teams/{apex['team_id']}").json()
    assert "auction_history" in team_detail
    assert "bid_history" in team_detail
    assert any(b["amount"] == winning_amount for b in team_detail["bid_history"])

    # Verify Undo reconciles budget & squad
    history = client.get(f"/api/v1/auctions/{a_id}/history").json()
    latest_res_id = history[0]["id"]
    undo_res = client.post(
        f"/api/v1/auctions/{a_id}/undo/{latest_res_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert undo_res.status_code == 200
    reconciled_snap = client.get(f"/api/v1/auctions/{a_id}").json()
    apex_reconciled = next(t for t in reconciled_snap["teams"] if t["team_id"] == apex["team_id"])
    assert apex_reconciled["remaining_budget"] == pytest.approx(apex_initial_rem)
    assert apex_reconciled["squad_count"] == apex["squad_count"]


def test_team_entry_size_and_spectator_readonly(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    viewer_token = _login(client, "viewer@footballarena.io", "Viewer#2026")
    t_id = client.get("/api/v1/tournaments").json()[0]["id"]

    # Spectator cannot create team
    bad_team = client.post(
        "/api/v1/teams",
        headers={"Authorization": f"Bearer {viewer_token}"},
        json={
            "name": "Blocked FC",
            "short_name": "BLK",
            "owner_name": "Viewer",
            "tournament_id": t_id,
            "squad_limit": 12,
        },
    )
    assert bad_team.status_code == 403

    # Admin enters team with custom team size (squad_limit = 18) and budget
    ok_team = client.post(
        "/api/v1/teams",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "name": "Chittagong Kings",
            "short_name": "CTG",
            "owner_name": "Kings Group",
            "captain_name": "M. Islam",
            "tournament_id": t_id,
            "squad_limit": 18,
            "initial_budget": 12000000,
        },
    )
    assert ok_team.status_code == 201, ok_team.text
    created = ok_team.json()
    assert created["squad_limit"] == 18
    assert created["initial_budget"] == pytest.approx(12000000.0)



def test_standings_calculation_and_reports(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    tournaments = client.get("/api/v1/tournaments").json()
    t_id = tournaments[0]["id"]

    standings = client.get(f"/api/v1/standings/{t_id}").json()
    assert len(standings) >= 6
    # Verify sorting & points formula: pts == W*3 + D
    for s in standings:
        assert s["points"] == s["won"] * 3 + s["drawn"]
        assert s["goal_difference"] == s["goals_for"] - s["goals_against"]

    # Export CSV, XLSX, PDF reports
    for fmt in ("csv", "xlsx", "pdf"):
        rep = client.get(
            f"/api/v1/reports/standings/export?tournament_id={t_id}&fmt={fmt}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert rep.status_code == 200
        assert len(rep.content) > 100


def test_fixtures_live_match_events_and_knockout_advancement(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    tournaments = client.get("/api/v1/tournaments").json()
    t_id = tournaments[0]["id"]

    # Generate knockout brackets from standings
    brackets = client.post(
        f"/api/v1/brackets/{t_id}/generate",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert brackets.status_code == 200, brackets.text
    b_list = brackets.json()
    assert len(b_list) >= 4

    r1 = next(b for b in b_list if b["round_order"] == 1 and b["slot_number"] == 1)
    assert r1["match_id"] is not None
    assert r1["home_team_id"] is not None

    # Complete Round 1 slot 1 with a live goal event and verify winner advances to next round
    ev_res = client.post(
        f"/api/v1/matches/{r1['match_id']}/events",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "team_id": r1["home_team_id"],
            "event_type": "GOAL",
            "minute": 42,
            "description": "Top-corner strike",
        },
    )
    assert ev_res.status_code == 200
    assert ev_res.json()["home_score"] == 1

    comp_res = client.patch(
        f"/api/v1/matches/{r1['match_id']}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"status": "COMPLETED"},
    )
    assert comp_res.status_code == 200

    updated_brackets = client.get(f"/api/v1/brackets/{t_id}").json()
    nxt_slot = next(b for b in updated_brackets if b["round_order"] == 2 and b["slot_number"] == 1)
    assert nxt_slot["home_team_id"] == r1["home_team_id"]


def test_unsold_requeues_to_category_end_captain_bid_and_toss(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    cap_apex_token = _login(client, "manager.apex@footballarena.io", "Manager#2026")
    cap_titans_token = _login(client, "manager.titans@footballarena.io", "Manager#2026")
    cap_royals_token = _login(client, "manager.royals@footballarena.io", "Manager#2026")

    auction = client.get("/api/v1/auctions").json()[0]
    a_id = auction["id"]
    teams = auction["teams"]
    assert len(teams) >= 8
    apex = next(t for t in teams if t["short_name"] == "APX")
    titans = next(t for t in teams if t["short_name"] == "MTT")
    royals = next(t for t in teams if t["short_name"] == "RST")

    # Verify max_bid_allowed reserves points for remaining squad members
    assert apex["squad_limit"] == 6
    assert apex["max_bid_allowed"] <= apex["remaining_budget"]

    # Pick first Category A lot and mark UNSOLD -> must move to LAST of CATEGORY_A (before CATEGORY_D)
    cat_a_lots = [q for q in auction["queued_lots"] if q["player"]["category"] == "CATEGORY_A"]
    assert len(cat_a_lots) >= 2
    first_cat_a = cat_a_lots[0]

    start_res = client.post(
        f"/api/v1/auctions/{a_id}/start-lot",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"auction_player_id": first_cat_a["id"]},
    )
    assert start_res.status_code == 200

    unsold_res = client.post(
        f"/api/v1/auctions/{a_id}/unsold",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert unsold_res.status_code == 200
    queued_after = unsold_res.json()["queued_lots"]
    cat_a_after = [q for q in queued_after if q["player"]["category"] == "CATEGORY_A"]
    assert cat_a_after[-1]["id"] == first_cat_a["id"]
    first_cat_d_idx = next(i for i, q in enumerate(queued_after) if q["player"]["category"] == "CATEGORY_D")
    last_cat_a_idx = max(i for i, q in enumerate(queued_after) if q["player"]["category"] == "CATEGORY_A")
    assert last_cat_a_idx < first_cat_d_idx

    # Start next lot and test Captain-only bidding + 3-team Tie + Toss
    s2 = client.post(
        f"/api/v1/auctions/{a_id}/start-lot",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={},
    ).json()
    base = s2["current_lot"]["base_price"]

    # Captain cannot bid for another team
    cross = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {cap_apex_token}"},
        json={"team_id": titans["team_id"], "amount": base},
    )
    assert cross.status_code == 403

    # 3 Captains tie on top bid
    assert client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {cap_apex_token}"},
        json={"team_id": apex["team_id"], "amount": base},
    ).status_code == 200
    assert client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {cap_titans_token}"},
        json={"team_id": titans["team_id"], "amount": base, "allow_tie": True},
    ).status_code == 200
    t3 = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {cap_royals_token}"},
        json={"team_id": royals["team_id"], "amount": base, "allow_tie": True},
    )
    assert t3.status_code == 200
    assert t3.json()["is_tied"] is True
    assert len(t3.json()["tied_team_ids"]) == 3

    # Admin resolves 3-way tie via Toss
    toss_res = client.post(
        f"/api/v1/auctions/{a_id}/toss",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={},
    )
    assert toss_res.status_code == 200, toss_res.text
    toss_data = toss_res.json()
    assert toss_data["toss"]["winner_team_id"] in {apex["team_id"], titans["team_id"], royals["team_id"]}
    assert toss_data["snapshot"]["teams"][0]["team_id"] == toss_data["toss"]["winner_team_id"]
    client.post(f"/api/v1/auctions/{a_id}/unsold", headers={"Authorization": f"Bearer {admin_token}"})


def test_live_voice_call_webrtc_signaling(client: TestClient):
    ice = client.get("/api/v1/voice/ice-config")
    assert ice.status_code == 200
    assert len(ice.json()["iceServers"]) >= 2

    room_id = "test-arena-voice"
    with client.websocket_connect(f"/api/v1/ws/voice/{room_id}?peer_id=peerA&name=Admin&role=ADMIN") as ws_a:
        init_a = ws_a.receive_json()
        assert init_a["type"] == "VOICE_PEERS"
        assert init_a["peers"] == []

        with client.websocket_connect(f"/api/v1/ws/voice/{room_id}?peer_id=peerB&name=Captain&role=APX") as ws_b:
            init_b = ws_b.receive_json()
            assert init_b["type"] == "VOICE_PEERS"
            assert len(init_b["peers"]) == 1
            assert init_b["peers"][0]["peer_id"] == "peerA"

            joined_a = ws_a.receive_json()
            assert joined_a["type"] == "VOICE_PEER_JOINED"
            assert joined_a["peer"]["peer_id"] == "peerB"

            # Relay OFFER from peerB -> peerA
            ws_b.send_json({"type": "OFFER", "to": "peerA", "sdp": {"type": "offer", "sdp": "v=0..."}})
            relayed = ws_a.receive_json()
            assert relayed["type"] == "OFFER"
            assert relayed["from"] == "peerB"

        left_a = ws_a.receive_json()
        assert left_a["type"] == "VOICE_PEER_LEFT"
        assert left_a["peer_id"] == "peerB"


def test_captain_card_own_team_access_and_30s_countdown_reset(client: TestClient):
    # Captain login returns managed_team_id & managed_team_name
    login_res = client.post("/api/v1/auth/login", json={"email": "mgr_apex", "password": "Manager#2026"})
    assert login_res.status_code == 200
    data = login_res.json()
    assert data["user"]["managed_team_id"] is not None
    assert data["user"]["managed_team_name"] == "Apex FC"
    cap_token = data["access_token"]
    own_team_id = data["user"]["managed_team_id"]

    # Captain can update formation on own team, but blocked on another team
    teams = client.get("/api/v1/teams").json()
    other_team = next(t for t in teams if t["id"] != own_team_id)

    ok_form = client.put(
        f"/api/v1/teams/{own_team_id}/formation",
        headers={"Authorization": f"Bearer {cap_token}"},
        json={"formation": "4-2-3-1", "slots": []},
    )
    assert ok_form.status_code == 200

    blocked_form = client.put(
        f"/api/v1/teams/{other_team['id']}/formation",
        headers={"Authorization": f"Bearer {cap_token}"},
        json={"formation": "4-4-2", "slots": []},
    )
    assert blocked_form.status_code == 403

    # Verify auto-increment next_min_bid and 30s countdown reset on successive bids
    admin_token = _login(client, "1234", "1234")
    a_id = client.get("/api/v1/auctions").json()[0]["id"]
    lot_snap = client.post(f"/api/v1/auctions/{a_id}/start-lot", headers={"Authorization": f"Bearer {admin_token}"}, json={}).json()
    base = lot_snap["current_lot"]["base_price"]
    assert lot_snap["seconds_remaining"] == 30

    b1 = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {cap_token}"},
        json={"team_id": own_team_id},  # omits amount -> auto-uses base/next increment
    )
    assert b1.status_code == 200
    s1 = b1.json()
    assert s1["current_lot"]["current_bid"] == base
    assert s1["next_min_bid"] == base + s1["min_bid_increment"]
    assert s1["seconds_remaining"] == 30

    cap2_token = _login(client, "mgr_titans", "Manager#2026")
    titans_id = next(t for t in s1["teams"] if t["short_name"] == "MTT")["team_id"]
    b2 = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {cap2_token}"},
        json={"team_id": titans_id},  # auto-increments top bid
    )
    assert b2.status_code == 200
    s2 = b2.json()
    assert s2["current_lot"]["current_bid"] == base + s1["min_bid_increment"]
    assert s2["seconds_remaining"] == 30
    assert s2["teams"][0]["team_id"] == titans_id
    client.post(f"/api/v1/auctions/{a_id}/unsold", headers={"Authorization": f"Bearer {admin_token}"})


def test_configurable_category_a_one_third_budget_split(client: TestClient):
    admin_token = _login(client, "1234", "1234")
    a_id = client.get("/api/v1/auctions").json()[0]["id"]
    snap = client.get(f"/api/v1/auctions/{a_id}").json()

    # Default split is 1/3 (33.3333%) for Category A and 2/3 (66.6667%) for B, C, D
    assert snap["budget_rules"]["enable_category_budget_cap"] is True
    assert snap["budget_rules"]["category_a_share_percent"] == pytest.approx(33.3333, abs=0.01)

    apex = next(t for t in snap["teams"] if t["short_name"] == "APX")
    assert apex["cat_a_cap"] == pytest.approx(apex["initial_budget"] / 3.0, abs=10.0)
    assert apex["cat_bcd_cap"] == pytest.approx(apex["initial_budget"] * 2.0 / 3.0, abs=10.0)

    # Start a Category A lot and confirm a bid above Category A 1/3 allowance is rejected
    cat_a_lot = next(q for q in snap["queued_lots"] if q["player"]["category"] == "CATEGORY_A")
    client.post(
        f"/api/v1/auctions/{a_id}/start-lot",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"auction_player_id": cat_a_lot["id"]},
    )
    over_cat_a = client.post(
        f"/api/v1/auctions/{a_id}/bid",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"team_id": apex["team_id"], "amount": apex["cat_a_remaining"] + 100000},
    )
    assert over_cat_a.status_code == 400
    assert "Category A limit" in over_cat_a.json()["detail"]

    # Admin can configure the Category A percentage in the system (e.g. 40% Cat A / 60% B,C,D)
    upd = client.patch(
        f"/api/v1/auctions/{a_id}/settings",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"category_a_share_percent": 40.0, "enable_category_budget_cap": True},
    )
    assert upd.status_code == 200
    assert upd.json()["budget_rules"]["category_a_share_percent"] == pytest.approx(40.0)
    assert upd.json()["budget_rules"]["category_bcd_share_percent"] == pytest.approx(60.0)
    # Restore 1/3 default
    client.patch(
        f"/api/v1/auctions/{a_id}/settings",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"category_a_share_percent": 33.3333, "enable_category_budget_cap": True},
    )
    client.post(f"/api/v1/auctions/{a_id}/unsold", headers={"Authorization": f"Bearer {admin_token}"})


def test_clean_startup_without_default_tournament_or_cards():
    from app.core.config import Settings, normalize_database_url
    assert Settings.model_fields["AUTO_SEED_DEMO"].default is False
    assert Settings.model_fields["ADMIN_USERNAME"].default == "1234"
    assert Settings.model_fields["ADMIN_PASSWORD"].default == "1234"
    neon_url = normalize_database_url("postgresql://user:pass@ep-cool-wave.us-east-2.aws.neon.tech/neondb?channel_binding=require")
    assert neon_url.startswith("postgresql+psycopg://")
    assert "sslmode=require" in neon_url
    assert "channel_binding" not in neon_url
    pasted_psql = normalize_database_url("psql 'postgresql://user:pass@ep-cool-wave.us-east-2.aws.neon.tech/neondb?sslmode=require'")
    assert pasted_psql.startswith("postgresql+psycopg://")
    assert "'" not in pasted_psql


def test_health_reports_database_and_tables(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["database"] in {"sqlite", "postgresql"}
    assert "is_persistent_postgres" in body
    assert body["table_count"] >= 21
    sys_res = client.get("/api/v1/system/status")
    assert sys_res.status_code == 200
    assert sys_res.json()["table_count"] == body["table_count"]


def test_custom_player_card_import_extract_auction_display_and_media_persistence(client: TestClient):
    import io
    from pathlib import Path
    from PIL import Image
    from app.core.config import settings

    admin_token = _login(client, "1234", "1234")
    t_id = client.get("/api/v1/tournaments").json()[0]["id"]

    # Create a custom gold-framed PNG card image (simulating user-created card)
    buf = io.BytesIO()
    img = Image.new("RGBA", (300, 420), (212, 165, 68, 255))
    img.save(buf, format="PNG")
    buf.seek(0)

    # 1. Extract data from imported custom card filename & artwork
    ext_res = client.post(
        "/api/v1/cards/extract",
        headers={"Authorization": f"Bearer {admin_token}"},
        files={"file": ("Jamal_Bhuyan_CDM_89_CatA_750K.png", buf.getvalue(), "image/png")},
    )
    assert ext_res.status_code == 200, ext_res.text
    ext_data = ext_res.json()
    assert ext_data["custom_card_url"].startswith("/storage/uploads/")
    assert ext_data["position"] == "CDM"
    assert ext_data["category"] == "CATEGORY_A"
    assert ext_data["overall_rating"] == 89
    assert ext_data["card_value"] == 750000.0
    assert "Jamal" in ext_data["full_name"]

    # Verify DB-backed storage survives deleting local disk file
    stored_filename = Path(ext_data["custom_card_url"]).name
    disk_file = settings.uploads_dir / stored_filename
    if disk_file.exists():
        disk_file.unlink()
    media_get = client.get(ext_data["custom_card_url"])
    assert media_get.status_code == 200
    assert media_get.headers["content-type"] == "image/png"

    # 2. Save player with custom_card_url and verify Auction snapshot exposes it
    create_res = client.post(
        "/api/v1/players",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "tournament_id": t_id,
            "full_name": ext_data["full_name"],
            "nationality": "Bangladesh",
            "position": ext_data["position"],
            "category": ext_data["category"],
            "overall_rating": ext_data["overall_rating"],
            "base_price": ext_data["base_price"],
            "jersey_number": 6,
            "custom_card_url": ext_data["custom_card_url"],
        },
    )
    assert create_res.status_code == 201, create_res.text
    created = create_res.json()
    assert created["custom_card_url"] == ext_data["custom_card_url"]

    # Verify Download PNG & PDF serve cleanly even with custom card
    assert client.get(f"/api/v1/cards/{created['id']}/download?fmt=png").status_code == 200
    pdf_dl = client.get(f"/api/v1/cards/{created['id']}/download?fmt=pdf")
    assert pdf_dl.status_code == 200
    assert pdf_dl.content.startswith(b"%PDF")

    # Verify Auctions API includes custom_card_url in queued/current lots
    new_auc = client.post(
        "/api/v1/auctions",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"tournament_id": t_id, "title": "Custom Card Showcase Auction", "min_bid_increment": 50000, "countdown_seconds": 30},
    )
    assert new_auc.status_code == 201, new_auc.text
    snap = new_auc.json()
    matching = [q for q in snap["queued_lots"] if q["player"]["id"] == created["id"]]
    assert len(matching) == 1
    assert matching[0]["player"]["custom_card_url"] == ext_data["custom_card_url"]

