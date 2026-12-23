from datetime import datetime, timedelta, timezone
import secrets
from threading import Lock
from typing import Optional
import uuid
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.core.deps import ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, write_activity_log, write_audit_log
from app.models.auth_audit import Notification, User
from app.models.auction import Auction, AuctionBid, AuctionPlayer, AuctionResult
from app.models.player import Player
from app.models.tournament import Team, TeamSquad, Tournament, TournamentTeam


CATEGORY_PRIORITY = {
    "SPECIAL": 0,
    "CATEGORY_A": 1,
    "CATEGORY_B": 2,
    "CATEGORY_C": 3,
    "CATEGORY_D": 4,
}


def get_category_budget_rules(db: Session, tournament_id: uuid.UUID) -> tuple[bool, float, float]:
    """Returns (enabled, cat_a_share_percent, cat_bcd_share_percent)."""
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    cfg = (t.rules_config if t and isinstance(t.rules_config, dict) else {}) or {}
    enabled = bool(cfg.get("enable_category_budget_cap", True))
    cat_a_pct = float(cfg.get("category_a_share_percent", 33.3333))
    cat_a_pct = max(1.0, min(99.0, cat_a_pct))
    cat_bcd_pct = round(100.0 - cat_a_pct, 4)
    return enabled, cat_a_pct, cat_bcd_pct


def compute_team_max_bid(
    db: Session,
    auction: Auction,
    tt: TournamentTeam,
    squad_count: int,
    active_category: Optional[str] = None,
) -> dict:
    """Computes slot-reserved max bid and Category A (1/3) vs B/C/D (2/3) pool allowances."""
    remaining_slots = max(0, tt.squad_limit - squad_count)
    full_points = float(tt.initial_budget)
    enabled, cat_a_pct, cat_bcd_pct = get_category_budget_rules(db, auction.tournament_id)

    cat_a_cap = round(full_points * (cat_a_pct / 100.0), 2)
    cat_bcd_cap = round(full_points - cat_a_cap, 2)

    squad_rows = (
        db.query(TeamSquad, Player.category)
        .join(Player, TeamSquad.player_id == Player.id)
        .filter(TeamSquad.tournament_id == auction.tournament_id, TeamSquad.team_id == tt.team_id)
        .all()
    )
    cat_a_spent = round(sum(float(sq.purchase_price) for sq, cat in squad_rows if cat == "CATEGORY_A"), 2)
    cat_bcd_spent = round(sum(float(sq.purchase_price) for sq, cat in squad_rows if cat in {"CATEGORY_B", "CATEGORY_C", "CATEGORY_D"}), 2)

    cat_a_remaining = max(0.0, round(cat_a_cap - cat_a_spent, 2))
    cat_bcd_remaining = max(0.0, round(cat_bcd_cap - cat_bcd_spent, 2))

    if remaining_slots == 0:
        return {
            "max_bid_allowed": 0.0,
            "remaining_slots": 0,
            "min_reserve_per_slot": 0.0,
            "cat_a_cap": cat_a_cap,
            "cat_a_spent": cat_a_spent,
            "cat_a_remaining": cat_a_remaining,
            "cat_bcd_cap": cat_bcd_cap,
            "cat_bcd_spent": cat_bcd_spent,
            "cat_bcd_remaining": cat_bcd_remaining,
        }

    queued_prices = [
        float(ap.base_price)
        for ap in db.query(AuctionPlayer)
        .filter(
            AuctionPlayer.auction_id == auction.id,
            AuctionPlayer.status.in_(["QUEUED", "ACTIVE", "PAUSED", "SKIPPED"]),
        )
        .all()
    ]
    min_base = min(queued_prices) if queued_prices else 0.0
    reserve_needed = max(0, remaining_slots - 1) * min_base
    slot_max = max(0.0, float(tt.remaining_budget) - reserve_needed)

    effective_max = slot_max
    if enabled and active_category == "CATEGORY_A":
        effective_max = min(slot_max, cat_a_remaining)
    elif enabled and active_category in {"CATEGORY_B", "CATEGORY_C", "CATEGORY_D"}:
        effective_max = min(slot_max, cat_bcd_remaining)

    return {
        "max_bid_allowed": round(effective_max, 2),
        "remaining_slots": remaining_slots,
        "min_reserve_per_slot": min_base,
        "cat_a_cap": cat_a_cap,
        "cat_a_spent": cat_a_spent,
        "cat_a_remaining": cat_a_remaining,
        "cat_bcd_cap": cat_bcd_cap,
        "cat_bcd_spent": cat_bcd_spent,
        "cat_bcd_remaining": cat_bcd_remaining,
    }


_auction_locks: dict[str, Lock] = {}
_locks_guard = Lock()


def _get_lock(auction_id: uuid.UUID) -> Lock:
    key = str(auction_id)
    with _locks_guard:
        if key not in _auction_locks:
            _auction_locks[key] = Lock()
        return _auction_locks[key]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def start_lot(
    db: Session,
    auction: Auction,
    actor: User,
    player_id: Optional[uuid.UUID] = None,
    auction_player_id: Optional[uuid.UUID] = None,
) -> AuctionPlayer:
    with _get_lock(auction.id):
        # Close any stuck ACTIVE lot only if explicitly needed
        active_lot = (
            db.query(AuctionPlayer)
            .filter(AuctionPlayer.auction_id == auction.id, AuctionPlayer.status.in_(["ACTIVE", "PAUSED"]))
            .first()
        )
        if active_lot:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another player lot is currently active or paused. Resolve it (SOLD/UNSOLD/SKIP) before starting a new lot.",
            )

        q = db.query(AuctionPlayer).filter(AuctionPlayer.auction_id == auction.id)
        if auction_player_id:
            lot = q.filter(AuctionPlayer.id == auction_player_id).first()
        elif player_id:
            lot = q.filter(AuctionPlayer.player_id == player_id).first()
        else:
            lot = q.filter(AuctionPlayer.status.in_(["QUEUED", "SKIPPED"])).order_by(AuctionPlayer.lot_order.asc()).first()

        if not lot:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No queued player found in this auction")
        if lot.status == "SOLD":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Player is already SOLD")

        player = db.query(Player).filter(Player.id == lot.player_id).first()
        if not player or player.availability_status == "SOLD":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Player is already assigned to a team")

        now = _utcnow()
        lot.status = "ACTIVE"
        lot.started_at = now
        lot.current_bid = None
        lot.highest_team_id = None
        auction.status = "LIVE"
        auction.current_auction_player_id = lot.id
        auction.timer_ends_at = now + timedelta(seconds=auction.countdown_seconds)
        auction.remaining_seconds_on_pause = None

        db.add(Notification(
            tournament_id=auction.tournament_id,
            event_type="AUCTION_STARTED",
            title=f"On the Block: {player.full_name}",
            message=f"{player.full_name} ({player.position}, OVR {player.overall_rating}) is now live with base price ${float(lot.base_price):,.0f}.",
            payload={"auction_id": str(auction.id), "player_id": str(player.id)},
        ))
        write_activity_log(
            db,
            tournament_id=auction.tournament_id,
            actor=actor,
            action="AUCTION_LOT_STARTED",
            entity_type="AuctionPlayer",
            entity_id=str(lot.id),
            summary=f"Started auction lot for {player.full_name} (${float(lot.base_price):,.0f}).",
        )
        db.commit()
        db.refresh(lot)
        return lot


def place_bid(
    db: Session,
    auction: Auction,
    team_id: uuid.UUID,
    bidder: User,
    requested_amount: Optional[float] = None,
    allow_tie: bool = False,
) -> AuctionBid:
    with _get_lock(auction.id):
        if auction.status != "LIVE":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Auction is not currently LIVE")
        if not auction.current_auction_player_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active player on the block")

        lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == auction.current_auction_player_id).first()
        if not lot or lot.status != "ACTIVE":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current lot is not active")

        team = db.query(Team).filter(Team.id == team_id).first()
        if not team:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")

        role_name = bidder.role.name if bidder.role else ""
        if role_name not in {ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN}:
            if team.manager_id != bidder.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only the team's own Captain can place bids for this team",
                )

        tt = (
            db.query(TournamentTeam)
            .filter(TournamentTeam.tournament_id == auction.tournament_id, TournamentTeam.team_id == team_id)
            .first()
        )
        if not tt:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Team is not enrolled in this tournament")

        squad_count = (
            db.query(TeamSquad)
            .filter(TeamSquad.tournament_id == auction.tournament_id, TeamSquad.team_id == team_id)
            .count()
        )
        if squad_count >= tt.squad_limit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{team.name} has reached the team size limit ({tt.squad_limit} members)",
            )

        base_price = float(lot.base_price)
        increment = float(auction.min_bid_increment)
        is_tie_bid = False

        if allow_tie and lot.current_bid is not None:
            bid_amount = float(requested_amount) if requested_amount is not None else float(lot.current_bid)
            if abs(bid_amount - float(lot.current_bid)) < 0.01:
                existing_same = (
                    db.query(AuctionBid)
                    .filter(
                        AuctionBid.auction_player_id == lot.id,
                        AuctionBid.team_id == team_id,
                        AuctionBid.amount == float(lot.current_bid),
                    )
                    .first()
                )
                if existing_same:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Your team is already at this top bid")
                is_tie_bid = True
            else:
                min_required = float(lot.current_bid) + increment
                if bid_amount < min_required:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Bid must be at least ${min_required:,.0f}")
        else:
            if lot.highest_team_id == team_id:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Your team already holds the highest bid")
            min_required = base_price if lot.current_bid is None else float(lot.current_bid) + increment
            bid_amount = float(requested_amount) if requested_amount is not None else min_required
            if bid_amount < min_required:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Bid must be at least ${min_required:,.0f}")

        if bid_amount > float(tt.remaining_budget):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient points. {team.name} available points: ${float(tt.remaining_budget):,.0f}",
            )

        active_cat = lot.player.category if lot.player else None
        limits = compute_team_max_bid(db, auction, tt, squad_count, active_category=active_cat)
        enabled_cap, cat_a_pct, cat_bcd_pct = get_category_budget_rules(db, auction.tournament_id)
        if enabled_cap and active_cat == "CATEGORY_A" and bid_amount > limits["cat_a_remaining"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Category A limit ({cat_a_pct:.1f}% of full points) exceeded. {team.name} Category A remaining: ${limits['cat_a_remaining']:,.0f}",
            )
        if enabled_cap and active_cat in {"CATEGORY_B", "CATEGORY_C", "CATEGORY_D"} and bid_amount > limits["cat_bcd_remaining"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Categories B/C/D limit ({cat_bcd_pct:.1f}% of full points) exceeded. {team.name} B/C/D remaining: ${limits['cat_bcd_remaining']:,.0f}",
            )
        if bid_amount > limits["max_bid_allowed"] and limits["remaining_slots"] > 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Card maximum bid for {team.name} is ${limits['max_bid_allowed']:,.0f} (must reserve points for {limits['remaining_slots'] - 1} more members)",
            )

        if not is_tie_bid:
            db.query(AuctionBid).filter(AuctionBid.auction_player_id == lot.id, AuctionBid.is_winning_bid.is_(True)).update(
                {"is_winning_bid": False}
            )
            lot.current_bid = bid_amount
            lot.highest_team_id = team_id

        bid = AuctionBid(
            auction_id=auction.id,
            auction_player_id=lot.id,
            team_id=team_id,
            bidder_user_id=bidder.id,
            amount=bid_amount,
            is_winning_bid=True,
        )
        db.add(bid)

        # Reset countdown timer so bidding continues after highest bid
        auction.timer_ends_at = _utcnow() + timedelta(seconds=auction.countdown_seconds)

        db.commit()
        db.refresh(bid)
        return bid


def pause_auction(db: Session, auction: Auction, actor: User) -> Auction:
    with _get_lock(auction.id):
        if auction.status != "LIVE":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only a LIVE auction can be paused")
        now = _utcnow()
        rem = 0
        if auction.timer_ends_at:
            te = auction.timer_ends_at
            if te.tzinfo is None:
                te = te.replace(tzinfo=timezone.utc)
            rem = max(0, int((te - now).total_seconds()))
        auction.status = "PAUSED"
        auction.remaining_seconds_on_pause = rem
        if auction.current_auction_player_id:
            lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == auction.current_auction_player_id).first()
            if lot and lot.status == "ACTIVE":
                lot.status = "PAUSED"
        write_audit_log(db, actor=actor, action="AUCTION_PAUSED", resource="Auction", resource_id=str(auction.id))
        db.commit()
        db.refresh(auction)
        return auction


def resume_auction(db: Session, auction: Auction, actor: User) -> Auction:
    with _get_lock(auction.id):
        if auction.status != "PAUSED":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Auction is not paused")
        rem = auction.remaining_seconds_on_pause or auction.countdown_seconds
        auction.status = "LIVE"
        auction.timer_ends_at = _utcnow() + timedelta(seconds=max(5, rem))
        auction.remaining_seconds_on_pause = None
        if auction.current_auction_player_id:
            lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == auction.current_auction_player_id).first()
            if lot and lot.status == "PAUSED":
                lot.status = "ACTIVE"
        write_audit_log(db, actor=actor, action="AUCTION_RESUMED", resource="Auction", resource_id=str(auction.id))
        db.commit()
        db.refresh(auction)
        return auction


def mark_lot_sold(db: Session, auction: Auction, actor: User) -> AuctionResult:
    with _get_lock(auction.id):
        if not auction.current_auction_player_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active lot to sell")
        lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == auction.current_auction_player_id).first()
        if not lot or lot.status not in {"ACTIVE", "PAUSED"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Lot is not active or paused")
        if not lot.highest_team_id or lot.current_bid is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot mark SOLD without at least one valid bid")

        # Prevent duplicate assignment
        existing_squad = (
            db.query(TeamSquad)
            .filter(TeamSquad.tournament_id == auction.tournament_id, TeamSquad.player_id == lot.player_id)
            .first()
        )
        if existing_squad:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Player is already assigned to a squad")

        tt = (
            db.query(TournamentTeam)
            .filter(TournamentTeam.tournament_id == auction.tournament_id, TournamentTeam.team_id == lot.highest_team_id)
            .first()
        )
        if not tt:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Winning team enrollment missing")

        final_price = float(lot.current_bid)
        if final_price > float(tt.remaining_budget):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Winning team no longer has sufficient budget")

        squad_count = (
            db.query(TeamSquad)
            .filter(TeamSquad.tournament_id == auction.tournament_id, TeamSquad.team_id == lot.highest_team_id)
            .count()
        )
        if squad_count >= tt.squad_limit:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Winning team squad is full")

        player = db.query(Player).filter(Player.id == lot.player_id).first()
        team = db.query(Team).filter(Team.id == lot.highest_team_id).first()

        # Atomic DB updates
        tt.total_spent = float(tt.total_spent) + final_price
        tt.remaining_budget = float(tt.remaining_budget) - final_price

        player.availability_status = "SOLD"
        player.sold_price = final_price
        player.current_team_id = team.id

        db.add(TeamSquad(
            tournament_id=auction.tournament_id,
            team_id=team.id,
            player_id=player.id,
            purchase_price=final_price,
            assigned_slot=player.position,
            is_starter=squad_count < 11,
        ))

        now = _utcnow()
        lot.status = "SOLD"
        lot.closed_at = now
        auction.current_auction_player_id = None
        auction.timer_ends_at = None
        auction.remaining_seconds_on_pause = None

        # Remove old result if this lot was previously undone
        db.query(AuctionResult).filter(AuctionResult.auction_player_id == lot.id).delete()
        result = AuctionResult(
            auction_id=auction.id,
            auction_player_id=lot.id,
            tournament_id=auction.tournament_id,
            player_id=player.id,
            winning_team_id=team.id,
            final_status="SOLD",
            final_price=final_price,
            processed_by_id=actor.id,
        )
        db.add(result)

        db.add(Notification(
            tournament_id=auction.tournament_id,
            event_type="PLAYER_SOLD",
            title=f"SOLD: {player.full_name}",
            message=f"{player.full_name} sold to {team.name} for ${final_price:,.0f}.",
            payload={"player_id": str(player.id), "team_id": str(team.id), "price": final_price},
        ))
        write_activity_log(
            db,
            tournament_id=auction.tournament_id,
            actor=actor,
            action="AUCTION_SOLD",
            entity_type="Player",
            entity_id=str(player.id),
            summary=f"{player.full_name} sold to {team.name} for ${final_price:,.0f}.",
        )
        write_audit_log(
            db,
            actor=actor,
            action="AUCTION_MARK_SOLD",
            resource="AuctionResult",
            resource_id=str(lot.id),
            after_state={"player_id": str(player.id), "team_id": str(team.id), "price": final_price},
        )
        db.commit()
        db.refresh(result)
        return result


def mark_lot_unsold(db: Session, auction: Auction, actor: User, skipped: bool = False) -> AuctionResult:
    """Every player must be sold: an unsold/skipped card automatically moves to the last position of its category."""
    with _get_lock(auction.id):
        if not auction.current_auction_player_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active lot")
        lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == auction.current_auction_player_id).first()
        if not lot or lot.status not in {"ACTIVE", "PAUSED"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Lot is not active or paused")

        player = db.query(Player).filter(Player.id == lot.player_id).first()
        target_category = player.category if player else "CATEGORY_B"

        # Clear current bid state and re-queue to the end of its own category
        lot.status = "QUEUED"
        lot.closed_at = None
        lot.current_bid = None
        lot.highest_team_id = None
        if player:
            player.availability_status = "AVAILABLE"

        # Reorder remaining queued lots so this lot sits at the very end of its category
        queued = (
            db.query(AuctionPlayer)
            .filter(
                AuctionPlayer.auction_id == auction.id,
                AuctionPlayer.status.in_(["QUEUED", "SKIPPED"]),
                AuctionPlayer.id != lot.id,
            )
            .order_by(AuctionPlayer.lot_order.asc())
            .all()
        )
        same_cat = [q for q in queued if (q.player.category if q.player else "") == target_category]
        before_cat = [q for q in queued if CATEGORY_PRIORITY.get(q.player.category if q.player else "CATEGORY_B", 9) < CATEGORY_PRIORITY.get(target_category, 9)]
        after_cat = [q for q in queued if CATEGORY_PRIORITY.get(q.player.category if q.player else "CATEGORY_B", 9) > CATEGORY_PRIORITY.get(target_category, 9)]

        new_order = before_cat + same_cat + [lot] + after_cat
        for idx, item in enumerate(new_order, start=1):
            item.lot_order = idx

        auction.current_auction_player_id = None
        auction.timer_ends_at = None
        auction.remaining_seconds_on_pause = None

        db.query(AuctionResult).filter(AuctionResult.auction_player_id == lot.id).delete()
        result = AuctionResult(
            auction_id=auction.id,
            auction_player_id=lot.id,
            tournament_id=auction.tournament_id,
            player_id=lot.player_id,
            winning_team_id=None,
            final_status="SKIPPED" if skipped else "UNSOLD",
            final_price=0.0,
            processed_by_id=actor.id,
            notes=f"Re-queued to end of {target_category}",
        )
        db.add(result)

        if player:
            db.add(Notification(
                tournament_id=auction.tournament_id,
                event_type="PLAYER_UNSOLD",
                title=f"RE-QUEUED TO END OF {target_category.replace('_', ' ')}: {player.full_name}",
                message=f"{player.full_name} went unsold and moved to the end of {target_category.replace('_', ' ')} so every player gets sold.",
            ))
            write_activity_log(
                db,
                tournament_id=auction.tournament_id,
                actor=actor,
                action="AUCTION_REQUEUED_CATEGORY_END",
                entity_type="Player",
                entity_id=str(player.id),
                summary=f"{player.full_name} moved to the end of {target_category}.",
            )
        db.commit()
        db.refresh(result)
        return result


def resolve_tie_toss(
    db: Session,
    auction: Auction,
    actor: User,
    contender_team_ids: Optional[list[uuid.UUID]] = None,
) -> dict:
    """When 2, 3, or more teams tie at the highest bid, run a cryptographically fair toss to pick the winner."""
    with _get_lock(auction.id):
        if not auction.current_auction_player_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active lot for toss")
        lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == auction.current_auction_player_id).first()
        if not lot or lot.status not in {"ACTIVE", "PAUSED"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Lot is not active or paused")

        if contender_team_ids and len(contender_team_ids) >= 2:
            pool_ids = list(dict.fromkeys(contender_team_ids))
        else:
            if lot.current_bid is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No bids placed to toss on")
            top_bids = (
                db.query(AuctionBid)
                .filter(AuctionBid.auction_player_id == lot.id, AuctionBid.amount == lot.current_bid)
                .all()
            )
            pool_ids = list(dict.fromkeys([b.team_id for b in top_bids]))

        if len(pool_ids) < 2:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least 2 tied teams are required for a toss")

        winner_id = secrets.choice(pool_ids)
        winner_team = db.query(Team).filter(Team.id == winner_id).first()
        contender_names = [
            t.name for t in db.query(Team).filter(Team.id.in_(pool_ids)).all()
        ]

        # If contender_team_ids were passed manually without bids yet, use base_price or current_bid
        if lot.current_bid is None:
            lot.current_bid = lot.base_price
        lot.highest_team_id = winner_id

        db.query(AuctionBid).filter(AuctionBid.auction_player_id == lot.id).update({"is_winning_bid": False})
        db.query(AuctionBid).filter(
            AuctionBid.auction_player_id == lot.id,
            AuctionBid.team_id == winner_id,
            AuctionBid.amount == lot.current_bid,
        ).update({"is_winning_bid": True})

        player = db.query(Player).filter(Player.id == lot.player_id).first()
        db.add(Notification(
            tournament_id=auction.tournament_id,
            event_type="AUCTION_TOSS",
            title=f"TIE-BREAK TOSS WINNER: {winner_team.name if winner_team else 'Team'}",
            message=f"Toss among {', '.join(contender_names)} for {player.full_name if player else 'Player'} won by {winner_team.name if winner_team else 'Team'}.",
        ))
        write_activity_log(
            db,
            tournament_id=auction.tournament_id,
            actor=actor,
            action="AUCTION_TOSS",
            entity_type="AuctionPlayer",
            entity_id=str(lot.id),
            summary=f"Toss won by {winner_team.name if winner_team else winner_id} from {len(pool_ids)} tied teams.",
        )
        db.commit()
        return {
            "winner_team_id": str(winner_id),
            "winner_team_name": winner_team.name if winner_team else "Team",
            "winner_team_short": winner_team.short_name if winner_team else "TM",
            "contenders": contender_names,
            "bid_amount": float(lot.current_bid),
        }


def undo_auction_result(db: Session, auction: Auction, result_id: uuid.UUID, actor: User) -> dict:
    with _get_lock(auction.id):
        result = db.query(AuctionResult).filter(AuctionResult.id == result_id, AuctionResult.auction_id == auction.id).first()
        if not result:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auction result not found")
        if result.final_status == "UNDONE":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Result was already undone")

        lot = db.query(AuctionPlayer).filter(AuctionPlayer.id == result.auction_player_id).first()
        player = db.query(Player).filter(Player.id == result.player_id).first()

        before = {
            "final_status": result.final_status,
            "winning_team_id": str(result.winning_team_id) if result.winning_team_id else None,
            "final_price": float(result.final_price),
        }

        if result.final_status == "SOLD" and result.winning_team_id:
            tt = (
                db.query(TournamentTeam)
                .filter(
                    TournamentTeam.tournament_id == result.tournament_id,
                    TournamentTeam.team_id == result.winning_team_id,
                )
                .first()
            )
            if tt:
                tt.total_spent = max(0.0, float(tt.total_spent) - float(result.final_price))
                tt.remaining_budget = min(float(tt.initial_budget), float(tt.remaining_budget) + float(result.final_price))

            db.query(TeamSquad).filter(
                TeamSquad.tournament_id == result.tournament_id,
                TeamSquad.player_id == result.player_id,
            ).delete()

        if player:
            player.availability_status = "AVAILABLE"
            player.sold_price = None
            player.current_team_id = None

        if lot:
            lot.status = "QUEUED"
            lot.current_bid = None
            lot.highest_team_id = None
            lot.closed_at = None

        result.final_status = "UNDONE"
        result.notes = f"Undone by {actor.full_name}"

        write_audit_log(
            db,
            actor=actor,
            action="AUCTION_RESULT_UNDONE",
            resource="AuctionResult",
            resource_id=str(result.id),
            before_state=before,
            after_state={"final_status": "UNDONE"},
        )
        write_activity_log(
            db,
            tournament_id=result.tournament_id,
            actor=actor,
            action="AUCTION_UNDO",
            entity_type="Player",
            entity_id=str(result.player_id),
            summary=f"Undid auction result for {player.full_name if player else 'player'}; budget & squad reconciled.",
        )
        db.commit()
        return {"status": "undone", "result_id": str(result.id)}
