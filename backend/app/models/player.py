import uuid
from datetime import date
from typing import Optional
from sqlalchemy import Boolean, Date, Float, ForeignKey, Index, Integer, LargeBinary, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.models.base import TimestampMixin, UUIDMixin


class MediaAsset(Base, UUIDMixin, TimestampMixin):
    """Stores uploaded photos & custom/generated player cards in PostgreSQL so files survive Render restarts."""

    __tablename__ = "media_assets"

    storage_key: Mapped[str] = mapped_column(String(260), unique=True, nullable=False, index=True)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class Player(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "players"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    player_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    photo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    custom_card_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    date_of_birth: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    nationality: Mapped[str] = mapped_column(String(80), default="International", nullable=False)
    position: Mapped[str] = mapped_column(String(10), nullable=False, index=True)  # GK, CB, LB, RB, CDM, CM, CAM, LW, RW, ST
    preferred_position: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    jersey_number: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    category: Mapped[str] = mapped_column(String(30), default="CATEGORY_B", nullable=False, index=True)  # CATEGORY_A, CATEGORY_B, CATEGORY_C, CATEGORY_D, SPECIAL
    base_price: Mapped[float] = mapped_column(Numeric(14, 2), default=100000.00, nullable=False)
    overall_rating: Mapped[int] = mapped_column(Integer, default=75, nullable=False, index=True)
    playing_foot: Mapped[str] = mapped_column(String(15), default="Right", nullable=False)
    previous_team: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    availability_status: Mapped[str] = mapped_column(String(30), default="AVAILABLE", nullable=False, index=True)  # AVAILABLE, SOLD, UNSOLD, INJURED, SUSPENDED
    sold_price: Mapped[Optional[float]] = mapped_column(Numeric(14, 2), nullable=True)
    current_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True, index=True)

    # Attribute ratings for Ultimate Team card visuals
    pace: Mapped[int] = mapped_column(Integer, default=75, nullable=False)
    shooting: Mapped[int] = mapped_column(Integer, default=72, nullable=False)
    passing: Mapped[int] = mapped_column(Integer, default=74, nullable=False)
    dribbling: Mapped[int] = mapped_column(Integer, default=75, nullable=False)
    defending: Mapped[int] = mapped_column(Integer, default=65, nullable=False)
    physical: Mapped[int] = mapped_column(Integer, default=73, nullable=False)

    tournament = relationship("Tournament", back_populates="players")
    current_team = relationship("Team", foreign_keys=[current_team_id])
    cards = relationship("PlayerCard", back_populates="player", cascade="all, delete-orphan")
    statistics = relationship("PlayerStatistic", back_populates="player", cascade="all, delete-orphan", uselist=False)
    squad_assignments = relationship("TeamSquad", back_populates="player", cascade="all, delete-orphan")


class PlayerCard(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "player_cards"

    player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="CASCADE"), nullable=False, index=True)
    template_tier: Mapped[str] = mapped_column(String(40), nullable=False)  # GOLD, SILVER, BRONZE, SPECIAL_DARK, LEGENDARY
    png_url: Mapped[str] = mapped_column(String(500), nullable=False)
    pdf_url: Mapped[str] = mapped_column(String(500), nullable=False)
    card_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    share_token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    is_latest: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    player = relationship("Player", back_populates="cards")


class PlayerStatistic(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "player_statistics"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    matches_played: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    goals: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    assists: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    yellow_cards: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    red_cards: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    clean_sheets: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    saves: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    motm_awards: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    penalties_scored: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    own_goals: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rating_points: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    player = relationship("Player", back_populates="statistics")
