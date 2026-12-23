import uuid
from datetime import datetime
from typing import Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.models.base import TimestampMixin, UUIDMixin


class Auction(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "auctions"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="SCHEDULED", nullable=False, index=True)  # SCHEDULED, LIVE, PAUSED, COMPLETED
    min_bid_increment: Mapped[float] = mapped_column(Numeric(14, 2), default=50000.00, nullable=False)
    countdown_seconds: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    auto_next_player: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    current_auction_player_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), nullable=True)
    timer_ends_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    remaining_seconds_on_pause: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    tournament = relationship("Tournament", back_populates="auctions")
    auction_players = relationship("AuctionPlayer", back_populates="auction", cascade="all, delete-orphan")


class AuctionPlayer(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "auction_players"

    auction_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("auctions.id", ondelete="CASCADE"), nullable=False, index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="CASCADE"), nullable=False, index=True)
    lot_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="QUEUED", nullable=False, index=True)  # QUEUED, ACTIVE, PAUSED, SOLD, UNSOLD, SKIPPED
    base_price: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    current_bid: Mapped[Optional[float]] = mapped_column(Numeric(14, 2), nullable=True)
    highest_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    auction = relationship("Auction", back_populates="auction_players")
    player = relationship("Player")
    highest_team = relationship("Team", foreign_keys=[highest_team_id])
    bids = relationship("AuctionBid", back_populates="auction_player", cascade="all, delete-orphan")
    result = relationship("AuctionResult", back_populates="auction_player", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("auction_id", "player_id", name="uq_auction_player"),
    )


class AuctionBid(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "auction_bids"

    auction_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("auctions.id", ondelete="CASCADE"), nullable=False, index=True)
    auction_player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("auction_players.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    bidder_user_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    amount: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    is_winning_bid: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    auction_player = relationship("AuctionPlayer", back_populates="bids")
    team = relationship("Team")
    bidder = relationship("User")

    __table_args__ = (
        Index("ix_auction_bids_lot_amount", "auction_player_id", "amount"),
    )


class AuctionResult(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "auction_results"

    auction_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("auctions.id", ondelete="CASCADE"), nullable=False, index=True)
    auction_player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("auction_players.id", ondelete="CASCADE"), nullable=False, unique=True)
    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="CASCADE"), nullable=False, index=True)
    winning_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True, index=True)
    final_status: Mapped[str] = mapped_column(String(20), nullable=False)  # SOLD, UNSOLD, UNDONE
    final_price: Mapped[float] = mapped_column(Numeric(14, 2), default=0.00, nullable=False)
    processed_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    auction_player = relationship("AuctionPlayer", back_populates="result")
    player = relationship("Player")
    winning_team = relationship("Team")
