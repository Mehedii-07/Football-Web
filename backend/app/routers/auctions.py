from datetime import datetime, timezone
import math
from typing import Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session, joinedload, selectinload
from app.core.database import get_db
from app.core.deps import ROLE_SUPER_ADMIN, ROLE_TEAM_MANAGER, ROLE_TOURNAMENT_ADMIN, assert_tournament_access, get_current_user, require_roles
from app.core.rate_limit import bid_rate_limiter
from app.models.auth_audit import User
from app.models.auction import Auction, AuctionBid, AuctionPlayer, AuctionResult
from app.models.player import Player
from app.models.tournament import TeamSquad, Tournament, TournamentTeam
from app.schemas.auction import AuctionCreate, AuctionSettingsUpdate, PlaceBidRequest, StartLotRequest, TossRequest
from app.services.auction_engine import (
    CATEGORY_PRIORITY,
    compute_team_max_bid,
    get_category_budget_rules,
    mark_lot_sold,
    mark_lot_unsold,
    pause_auction,
    place_bid,
    resolve_tie_toss,
    resume_auction,
    start_lot,
    undo_auction_result,
)
from app.services.websocket_manager import ws_manager

router = APIRouter(tags=["Live Auction"])


def build_auction_snapshot(db: Session, auction: Auction) -> dict:
    lots = (
        db.query(AuctionPlayer)
        .options(
            joinedload(AuctionPlayer.player).selectinload(Player.cards),
            joinedload(AuctionPlayer.highest_team),
        )
        .filter(AuctionPlayer.auction_id == auction.id)
        .order_by(AuctionPlayer.lot_order.asc())
        .all()
    )
    current_lot = None
    if auction.current_auction_player_id:
        current_lot = next((l for l in lots if l.id == auction.current_auction_player_id), None)

    seconds_remaining = 0
    if auction.status == "LIVE" and auction.timer_ends_at:
        te = auction.timer_ends_at
        if te.tzinfo is None:
            te = te.replace(tzinfo=timezone.utc)
        raw_secs = (te - datetime.now(timezone.utc)).total_seconds()
        seconds_remaining = min(auction.countdown_seconds, max(0, math.ceil(raw_secs)))
    elif auction.status == "PAUSED" and auction.remaining_seconds_on_pause is not None:
        seconds_remaining = auction.remaining_seconds_on_pause

    def _serialize_lot(l: AuctionPlayer) -> dict:
        p = l.player
        latest_card = next((c for c in p.cards if c.is_latest), None) if p else None
        return {
            "id": str(l.id),
            "player_id": str(l.player_id),
            "lot_order": l.lot_order,
            "status": l.status,
            "base_price": float(l.base_price),
            "current_bid": float(l.current_bid) if l.current_bid is not None else None,
            "highest_team_id": str(l.highest_team_id) if l.highest_team_id else None,
            "highest_team_name": l.highest_team.name if l.highest_team else None,
            "highest_team_short": l.highest_team.short_name if l.highest_team else None,
            "highest_team_color": l.highest_team.primary_color if l.highest_team else None,
            "player": {
                "id": str(p.id),
                "player_code": p.player_code,
                "full_name": p.full_name,
                "photo_url": p.photo_url,
                "custom_card_url": p.custom_card_url,
                "nationality": p.nationality,
                "position": p.position,
                "jersey_number": p.jersey_number,
                "category": p.category,
                "overall_rating": p.overall_rating,
                "playing_foot": p.playing_foot,
                "pace": p.pace,
                "shooting": p.shooting,
                "passing": p.passing,
                "dribbling": p.dribbling,
                "defending": p.defending,
                "physical": p.physical,
                "card_png_url": latest_card.png_url if latest_card else None,
            } if p else None,
        }

    recent_bids = []
    tied_team_ids: list[str] = []
    if current_lot:
        bids = (
            db.query(AuctionBid)
            .options(joinedload(AuctionBid.team), joinedload(AuctionBid.bidder))
            .filter(AuctionBid.auction_player_id == current_lot.id)
            .order_by(AuctionBid.amount.desc(), AuctionBid.created_at.desc())
            .limit(20)
            .all()
        )
        if current_lot.current_bid is not None:
            tied_team_ids = list(dict.fromkeys([
                str(b.team_id) for b in bids if float(b.amount) == float(current_lot.current_bid)
            ]))
        recent_bids = [
            {
                "id": str(b.id),
                "team_id": str(b.team_id),
                "team_name": b.team.name if b.team else "Team",
                "team_short": b.team.short_name if b.team else "TM",
                "team_color": b.team.primary_color if b.team else "#10b981",
                "bidder_name": b.bidder.full_name if b.bidder else "Captain",
                "amount": float(b.amount),
                "is_winning_bid": b.is_winning_bid,
                "created_at": b.created_at.isoformat(),
            }
            for b in bids
        ]

    # Batch-load all team enrollments and squad spending in 2 queries instead of 3 * N_teams
    tts = (
        db.query(TournamentTeam)
        .options(joinedload(TournamentTeam.team))
        .filter(TournamentTeam.tournament_id == auction.tournament_id)
        .all()
    )
    all_squad_rows = (
        db.query(TeamSquad.team_id, TeamSquad.purchase_price, Player.category)
        .join(Player, TeamSquad.player_id == Player.id)
        .filter(TeamSquad.tournament_id == auction.tournament_id)
        .all()
    )
    squad_by_team: dict[uuid.UUID, list[tuple[float, str]]] = {}
    for tm_id, price, cat in all_squad_rows:
        squad_by_team.setdefault(tm_id, []).append((float(price), cat))

    queued_prices = [float(l.base_price) for l in lots if l.status in {"QUEUED", "ACTIVE", "PAUSED", "SKIPPED"}]
    min_base = min(queued_prices) if queued_prices else 0.0

    teams_state = []
    highest_team_id_str = str(current_lot.highest_team_id) if current_lot and current_lot.highest_team_id else None
    active_category = current_lot.player.category if (current_lot and current_lot.player) else None
    cap_enabled, cat_a_pct, cat_bcd_pct = get_category_budget_rules(db, auction.tournament_id)

    for tt in tts:
        team_items = squad_by_team.get(tt.team_id, [])
        sq_count = len(team_items)
        remaining_slots = max(0, tt.squad_limit - sq_count)
        full_points = float(tt.initial_budget)
        cat_a_cap = round(full_points * (cat_a_pct / 100.0), 2)
        cat_bcd_cap = round(full_points - cat_a_cap, 2)
        cat_a_spent = round(sum(pr for pr, c in team_items if c == "CATEGORY_A"), 2)
        cat_bcd_spent = round(sum(pr for pr, c in team_items if c in {"CATEGORY_B", "CATEGORY_C", "CATEGORY_D"}), 2)
        cat_a_remaining = max(0.0, round(cat_a_cap - cat_a_spent, 2))
        cat_bcd_remaining = max(0.0, round(cat_bcd_cap - cat_bcd_spent, 2))

        if remaining_slots == 0:
            effective_max = 0.0
        else:
            reserve_needed = max(0, remaining_slots - 1) * min_base
            slot_max = max(0.0, float(tt.remaining_budget) - reserve_needed)
            effective_max = slot_max
            if cap_enabled and active_category == "CATEGORY_A":
                effective_max = min(slot_max, cat_a_remaining)
            elif cap_enabled and active_category in {"CATEGORY_B", "CATEGORY_C", "CATEGORY_D"}:
                effective_max = min(slot_max, cat_bcd_remaining)

        t_id_str = str(tt.team_id)
        is_top_bidder = (highest_team_id_str == t_id_str)
        is_tied_top = t_id_str in tied_team_ids and len(tied_team_ids) >= 2
        teams_state.append({
            "team_id": t_id_str,
            "name": tt.team.name if tt.team else "Team",
            "short_name": tt.team.short_name if tt.team else "TM",
            "color": tt.team.primary_color if tt.team else "#10b981",
            "manager_id": str(tt.team.manager_id) if tt.team and tt.team.manager_id else None,
            "captain_name": tt.team.captain_name if tt.team else None,
            "initial_budget": full_points,
            "remaining_budget": float(tt.remaining_budget),
            "total_spent": float(tt.total_spent),
            "squad_count": sq_count,
            "squad_limit": tt.squad_limit,
            "remaining_slots": remaining_slots,
            "min_reserve_per_slot": min_base,
            "max_bid_allowed": round(effective_max, 2),
            "cat_a_cap": cat_a_cap,
            "cat_a_spent": cat_a_spent,
            "cat_a_remaining": cat_a_remaining,
            "cat_bcd_cap": cat_bcd_cap,
            "cat_bcd_spent": cat_bcd_spent,
            "cat_bcd_remaining": cat_bcd_remaining,
            "is_highest_bidder": is_top_bidder,
            "is_tied_top": is_tied_top,
            "current_bid_amount": float(current_lot.current_bid) if ((is_top_bidder or is_tied_top) and current_lot and current_lot.current_bid is not None) else 0.0,
        })

    # Automatically move the current bid winner (or tied contenders) to the top of the table
    teams_state.sort(
        key=lambda t: (2 if t["is_highest_bidder"] else (1 if t["is_tied_top"] else 0), t["remaining_budget"]),
        reverse=True,
    )

    next_min_bid = 0.0
    if current_lot:
        next_min_bid = (
            float(current_lot.current_bid) + float(auction.min_bid_increment)
            if current_lot.current_bid is not None
            else float(current_lot.base_price)
        )

    return {
        "id": str(auction.id),
        "tournament_id": str(auction.tournament_id),
        "title": auction.title,
        "status": auction.status,
        "min_bid_increment": float(auction.min_bid_increment),
        "countdown_seconds": auction.countdown_seconds,
        "auto_next_player": auction.auto_next_player,
        "seconds_remaining": seconds_remaining,
        "next_min_bid": next_min_bid,
        "budget_rules": {
            "enable_category_budget_cap": cap_enabled,
            "category_a_share_percent": cat_a_pct,
            "category_bcd_share_percent": cat_bcd_pct,
        },
        "is_tied": len(tied_team_ids) >= 2,
        "tied_team_ids": tied_team_ids,
        "current_lot": _serialize_lot(current_lot) if current_lot else None,
        "recent_bids": recent_bids,
        "teams": teams_state,
        "queued_lots": [_serialize_lot(l) for l in lots if l.status in {"QUEUED", "SKIPPED"}],
        "completed_count": sum(1 for l in lots if l.status == "SOLD"),
        "total_lots": len(lots),
        "connected_users": ws_manager.room_count(f"auction:{auction.id}"),
    }


async def _broadcast_auction(db: Session, auction: Auction, event_type: str, extra: Optional[dict] = None) -> None:
    snap = build_auction_snapshot(db, auction)
    await ws_manager.broadcast(
        f"auction:{auction.id}",
        {"event": event_type, "snapshot": snap, **(extra or {})},
    )


@router.get("/auctions")
def list_auctions(tournament_id: Optional[uuid.UUID] = None, db: Session = Depends(get_db)):
    q = db.query(Auction)
    if tournament_id:
        q = q.filter(Auction.tournament_id == tournament_id)
    return [build_auction_snapshot(db, a) for a in q.order_by(Auction.created_at.desc()).all()]


@router.post("/auctions", status_code=status.HTTP_201_CREATED)
async def create_auction(
    payload: AuctionCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    assert_tournament_access(actor, payload.tournament_id)
    auction = Auction(
        tournament_id=payload.tournament_id,
        title=payload.title,
        min_bid_increment=payload.min_bid_increment,
        countdown_seconds=payload.countdown_seconds,
        auto_next_player=payload.auto_next_player,
    )
    db.add(auction)
    db.flush()

    p_q = db.query(Player).filter(
        Player.tournament_id == payload.tournament_id,
        Player.availability_status.in_(["AVAILABLE", "UNSOLD"]),
    )
    if payload.player_ids:
        p_q = p_q.filter(Player.id.in_(payload.player_ids))
    players = p_q.all()
    players.sort(key=lambda pl: (CATEGORY_PRIORITY.get(pl.category, 9), -pl.overall_rating))
    for idx, pl in enumerate(players, start=1):
        db.add(AuctionPlayer(
            auction_id=auction.id,
            player_id=pl.id,
            lot_order=idx,
            status="QUEUED",
            base_price=float(pl.base_price),
        ))
    db.commit()
    db.refresh(auction)
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "auctions", "tournament_id": str(auction.tournament_id)})
    return build_auction_snapshot(db, auction)


@router.get("/auctions/{auction_id}")
def get_auction(auction_id: uuid.UUID, db: Session = Depends(get_db)):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    return build_auction_snapshot(db, a)


@router.patch("/auctions/{auction_id}/settings")
async def update_auction_settings(
    auction_id: uuid.UUID,
    payload: AuctionSettingsUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    data = payload.model_dump(exclude_unset=True)
    enable_cap = data.pop("enable_category_budget_cap", None)
    cat_a_pct = data.pop("category_a_share_percent", None)
    for k, v in data.items():
        setattr(a, k, v)

    if enable_cap is not None or cat_a_pct is not None:
        t = db.query(Tournament).filter(Tournament.id == a.tournament_id).first()
        if t:
            cfg = dict(t.rules_config or {})
            if enable_cap is not None:
                cfg["enable_category_budget_cap"] = enable_cap
            if cat_a_pct is not None:
                cfg["category_a_share_percent"] = round(float(cat_a_pct), 4)
                cfg["category_bcd_share_percent"] = round(100.0 - float(cat_a_pct), 4)
            t.rules_config = cfg

    db.commit()
    db.refresh(a)
    await _broadcast_auction(db, a, "SETTINGS_UPDATED")
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/start-lot")
async def api_start_lot(
    auction_id: uuid.UUID,
    payload: StartLotRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    start_lot(db, a, actor, player_id=payload.player_id, auction_player_id=payload.auction_player_id)
    db.refresh(a)
    await _broadcast_auction(db, a, "LOT_STARTED")
    await ws_manager.broadcast("notifications:global", {"event": "AUCTION_STARTED", "title": "Live Auction Lot Started"})
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/bid")
async def api_place_bid(
    auction_id: uuid.UUID,
    payload: PlaceBidRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, ROLE_TEAM_MANAGER)),
):
    bid_rate_limiter.check(f"bid:{actor.id}:{auction_id}")
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    bid = place_bid(db, a, payload.team_id, actor, payload.amount, allow_tie=payload.allow_tie)
    db.refresh(a)
    await _broadcast_auction(
        db,
        a,
        "NEW_BID",
        {
            "bid": {
                "team_id": str(bid.team_id),
                "team_name": bid.team.name if bid.team else "Team",
                "team_short": bid.team.short_name if bid.team else "TM",
                "bidder_name": actor.full_name,
                "amount": float(bid.amount),
                "countdown_reset_to": a.countdown_seconds,
            }
        },
    )
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/toss")
async def api_resolve_toss(
    auction_id: uuid.UUID,
    payload: TossRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    toss_info = resolve_tie_toss(db, a, actor, contender_team_ids=payload.team_ids)
    db.refresh(a)
    await _broadcast_auction(db, a, "TOSS_RESULT", {"toss": toss_info})
    return {"toss": toss_info, "snapshot": build_auction_snapshot(db, a)}


@router.post("/auctions/{auction_id}/pause")
async def api_pause_auction(
    auction_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    pause_auction(db, a, actor)
    await _broadcast_auction(db, a, "AUCTION_PAUSED")
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/resume")
async def api_resume_auction(
    auction_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    resume_auction(db, a, actor)
    await _broadcast_auction(db, a, "AUCTION_RESUMED")
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/sell")
async def api_sell_lot(
    auction_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    result = mark_lot_sold(db, a, actor)
    if a.auto_next_player:
        try:
            start_lot(db, a, actor)
        except HTTPException:
            pass
    db.refresh(a)
    await _broadcast_auction(
        db,
        a,
        "LOT_SOLD",
        {
            "result": {
                "player_id": str(result.player_id),
                "player_name": result.player.full_name if result.player else "Player",
                "team_name": result.winning_team.name if result.winning_team else "Team",
                "final_price": float(result.final_price),
            }
        },
    )
    await ws_manager.broadcast("notifications:global", {"event": "DATA_SYNC", "scope": "auctions", "tournament_id": str(a.tournament_id)})
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/unsold")
async def api_unsold_lot(
    auction_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    result = mark_lot_unsold(db, a, actor, skipped=False)
    if a.auto_next_player:
        try:
            start_lot(db, a, actor)
        except HTTPException:
            pass
    db.refresh(a)
    await _broadcast_auction(
        db,
        a,
        "LOT_UNSOLD",
        {"result": {"player_id": str(result.player_id), "player_name": result.player.full_name if result.player else "Player"}},
    )
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/skip")
async def api_skip_lot(
    auction_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    mark_lot_unsold(db, a, actor, skipped=True)
    db.refresh(a)
    await _broadcast_auction(db, a, "LOT_SKIPPED")
    return build_auction_snapshot(db, a)


@router.post("/auctions/{auction_id}/undo/{result_id}")
async def api_undo_result(
    auction_id: uuid.UUID,
    result_id: uuid.UUID,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    assert_tournament_access(actor, a.tournament_id)
    res = undo_auction_result(db, a, result_id, actor)
    db.refresh(a)
    await _broadcast_auction(db, a, "LOT_UNDONE")
    return res


@router.get("/auctions/{auction_id}/history")
def get_auction_history(auction_id: uuid.UUID, db: Session = Depends(get_db)):
    results = (
        db.query(AuctionResult)
        .filter(AuctionResult.auction_id == auction_id)
        .order_by(AuctionResult.created_at.desc())
        .all()
    )
    return [
        {
            "id": str(r.id),
            "player_id": str(r.player_id),
            "player_name": r.player.full_name if r.player else "Player",
            "player_code": r.player.player_code if r.player else "-",
            "position": r.player.position if r.player else "-",
            "category": r.player.category if r.player else "-",
            "overall_rating": r.player.overall_rating if r.player else 75,
            "winning_team_id": str(r.winning_team_id) if r.winning_team_id else None,
            "winning_team_name": r.winning_team.name if r.winning_team else "-",
            "final_status": r.final_status,
            "final_price": float(r.final_price),
            "notes": r.notes,
            "created_at": r.created_at.isoformat(),
        }
        for r in results
    ]


@router.get("/auctions/{auction_id}/analytics")
def get_auction_analytics(auction_id: uuid.UUID, db: Session = Depends(get_db)):
    a = db.query(Auction).filter(Auction.id == auction_id).first()
    if not a:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction not found")
    results = db.query(AuctionResult).filter(AuctionResult.auction_id == auction_id).all()
    sold = [r for r in results if r.final_status == "SOLD"]
    unsold = [r for r in results if r.final_status == "UNSOLD"]
    total_bids = db.query(AuctionBid).filter(AuctionBid.auction_id == auction_id).count()
    highest = max(sold, key=lambda r: float(r.final_price), default=None)
    avg_price = sum(float(r.final_price) for r in sold) / len(sold) if sold else 0.0
    return {
        "total_sold": len(sold),
        "total_unsold": len(unsold),
        "total_bids": total_bids,
        "total_volume": sum(float(r.final_price) for r in sold),
        "average_price": round(avg_price, 2),
        "highest_sale": {
            "player_name": highest.player.full_name if highest and highest.player else None,
            "team_name": highest.winning_team.name if highest and highest.winning_team else None,
            "price": float(highest.final_price),
        } if highest else None,
    }


@router.websocket("/ws/auction/{auction_id}")
async def auction_websocket(websocket: WebSocket, auction_id: uuid.UUID, db: Session = Depends(get_db)):
    room = f"auction:{auction_id}"
    count = await ws_manager.connect(room, websocket)
    try:
        a = db.query(Auction).filter(Auction.id == auction_id).first()
        if a:
            await websocket.send_json({"event": "CONNECTED", "connected_users": count, "snapshot": build_auction_snapshot(db, a)})
        await ws_manager.broadcast(room, {"event": "PRESENCE", "connected_users": count})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "PONG", "connected_users": ws_manager.room_count(room)})
    except WebSocketDisconnect:
        count = await ws_manager.disconnect(room, websocket)
        await ws_manager.broadcast(room, {"event": "PRESENCE", "connected_users": count})
    except Exception:
        count = await ws_manager.disconnect(room, websocket)
        await ws_manager.broadcast(room, {"event": "PRESENCE", "connected_users": count})
