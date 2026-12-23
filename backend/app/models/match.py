import uuid
from datetime import date, datetime
from typing import Optional
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.models.base import TimestampMixin, UUIDMixin


class Match(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "matches"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("groups.id", ondelete="SET NULL"), nullable=True, index=True)
    home_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=True, index=True)
    away_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=True, index=True)
    stage: Mapped[str] = mapped_column(String(40), default="LEAGUE", nullable=False)  # LEAGUE, GROUP, QUARTER_FINAL, SEMI_FINAL, THIRD_PLACE, FINAL
    round_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    match_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    match_date: Mapped[date] = mapped_column(Date, nullable=False)
    kickoff_time: Mapped[str] = mapped_column(String(16), default="18:00", nullable=False)
    venue: Mapped[str] = mapped_column(String(200), default="Main Arena Stadium", nullable=False)
    referee: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="SCHEDULED", nullable=False, index=True)  # SCHEDULED, LIVE, HALFTIME, COMPLETED, CANCELLED, POSTPONED
    home_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    away_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    home_penalties: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    away_penalties: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    minute_elapsed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    winner_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
    motm_player_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    tournament = relationship("Tournament", back_populates="matches")
    group = relationship("Group")
    home_team = relationship("Team", foreign_keys=[home_team_id])
    away_team = relationship("Team", foreign_keys=[away_team_id])
    winner_team = relationship("Team", foreign_keys=[winner_team_id])
    motm_player = relationship("Player", foreign_keys=[motm_player_id])
    events = relationship("MatchEvent", back_populates="match", cascade="all, delete-orphan", order_by="MatchEvent.minute")


class MatchEvent(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "match_events"

    match_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("matches.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    player_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), nullable=True, index=True)
    assist_player_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), nullable=True)
    secondary_player_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), nullable=True)  # e.g. subbed off player
    event_type: Mapped[str] = mapped_column(String(30), nullable=False, index=True)  # GOAL, PENALTY, OWN_GOAL, YELLOW_CARD, RED_CARD, SUBSTITUTION, SAVE, MOTM
    minute: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    match = relationship("Match", back_populates="events")
    team = relationship("Team")
    player = relationship("Player", foreign_keys=[player_id])
    assist_player = relationship("Player", foreign_keys=[assist_player_id])
    secondary_player = relationship("Player", foreign_keys=[secondary_player_id])


class Standing(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "standings"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("groups.id", ondelete="SET NULL"), nullable=True, index=True)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    played: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    won: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    drawn: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    lost: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    goals_for: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    goals_against: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    goal_difference: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    points: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    form: Mapped[str] = mapped_column(String(15), default="", nullable=False)  # e.g. "WWDLW"
    qualification_status: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)  # QUALIFIED, PLAYOFF, ELIMINATED

    tournament = relationship("Tournament", back_populates="standings")
    group = relationship("Group", back_populates="standings")
    team = relationship("Team")

    __table_args__ = (
        UniqueConstraint("tournament_id", "team_id", name="uq_standing_tournament_team"),
    )


class TournamentBracket(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "tournament_brackets"

    tournament_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    round_name: Mapped[str] = mapped_column(String(40), nullable=False)  # QUARTER_FINAL, SEMI_FINAL, THIRD_PLACE, FINAL
    round_order: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    slot_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    match_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("matches.id", ondelete="SET NULL"), nullable=True)
    home_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
    away_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
    winner_team_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
    next_bracket_id: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid(as_uuid=True), ForeignKey("tournament_brackets.id", ondelete="SET NULL"), nullable=True)
    home_seed_label: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    away_seed_label: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)

    tournament = relationship("Tournament", back_populates="brackets")
    match = relationship("Match")
    home_team = relationship("Team", foreign_keys=[home_team_id])
    away_team = relationship("Team", foreign_keys=[away_team_id])
    winner_team = relationship("Team", foreign_keys=[winner_team_id])
