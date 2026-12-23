import uuid
from datetime import date
from typing import Optional
from sqlalchemy import Boolean, Date, Float, ForeignKey, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.models.base import TimestampMixin, UUIDMixin


class Tournament(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "tournaments"

    name: Mapped[str] = mapped_column(String(180), nullable=False, index=True)
    logo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    venue: Mapped[str] = mapped_column(String(200), nullable=False)
    number_of_teams: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    squad_size: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    format: Mapped[str] = mapped_column(String(50), default="LEAGUE", nullable=False)  # LEAGUE, KNOCKOUT, GROUP_KNOCKOUT, LEAGUE_KNOCKOUT
    auction_budget: Mapped[float] = mapped_column(Numeric(14, 2), default=10000000.00, nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="UPCOMING", nullable=False, index=True)  # UPCOMING, REGISTRATION, AUCTION, LIVE, COMPLETED
    head_to_head_tiebreaker: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    rules_config: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    groups = relationship("Group", back_populates="tournament", cascade="all, delete-orphan")
    tournament_teams = relationship("TournamentTeam", back_populates="tournament", cascade="all, delete-orphan")
    players = relationship("Player", back_populates="tournament", cascade="all, delete-orphan")
    auctions = relationship("Auction", back_populates="tournament", cascade="all, delete-orphan")
    matches = relationship("Match", back_populates="tournament", cascade="all, delete-orphan")
    standings = relationship("Standing", back_populates="tournament", cascade="all, delete-orphan")
    brackets = relationship("TournamentBracket", back_populates="tournament", cascade="all, delete-orphan")


class Group(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "groups"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(60), nullable=False)  # e.g., "Group A"
    display_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    tournament = relationship("Tournament", back_populates="groups")
    standings = relationship("Standing", back_populates="group")

    __table_args__ = (
        UniqueConstraint("tournament_id", "name", name="uq_group_tournament_name"),
    )


class Team(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "teams"

    name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    short_name: Mapped[str] = mapped_column(String(10), nullable=False)
    logo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    primary_color: Mapped[str] = mapped_column(String(20), default="#10b981", nullable=False)
    secondary_color: Mapped[str] = mapped_column(String(20), default="#0f172a", nullable=False)
    owner_name: Mapped[str] = mapped_column(String(150), nullable=False)
    captain_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    manager_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    formation: Mapped[str] = mapped_column(String(30), default="4-3-3", nullable=False)
    formation_layout: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    manager = relationship("User", back_populates="managed_teams")
    tournament_entries = relationship("TournamentTeam", back_populates="team", cascade="all, delete-orphan")
    squad_entries = relationship("TeamSquad", back_populates="team", cascade="all, delete-orphan")


class TournamentTeam(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "tournament_teams"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("groups.id", ondelete="SET NULL"), nullable=True)
    initial_budget: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    remaining_budget: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    total_spent: Mapped[float] = mapped_column(Numeric(14, 2), default=0.00, nullable=False)
    squad_limit: Mapped[int] = mapped_column(Integer, default=15, nullable=False)

    tournament = relationship("Tournament", back_populates="tournament_teams")
    team = relationship("Team", back_populates="tournament_entries", lazy="selectin")
    group = relationship("Group")

    __table_args__ = (
        UniqueConstraint("tournament_id", "team_id", name="uq_tournament_team"),
        Index("ix_tournament_teams_lookup", "tournament_id", "team_id"),
    )


class TeamSquad(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "team_squads"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="CASCADE"), nullable=False, index=True)
    purchase_price: Mapped[float] = mapped_column(Numeric(14, 2), default=0.00, nullable=False)
    assigned_slot: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)  # e.g. GK, LCB, ST on formation pitch
    is_starter: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_captain: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    team = relationship("Team", back_populates="squad_entries")
    player = relationship("Player", back_populates="squad_assignments")

    __table_args__ = (
        UniqueConstraint("tournament_id", "player_id", name="uq_squad_tournament_player"),
    )
