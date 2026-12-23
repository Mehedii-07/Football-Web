from datetime import date
from typing import Optional
import uuid
from pydantic import BaseModel, Field


class MatchCreate(BaseModel):
    tournament_id: uuid.UUID
    group_id: Optional[uuid.UUID] = None
    home_team_id: uuid.UUID
    away_team_id: uuid.UUID
    stage: str = "LEAGUE"
    round_number: int = Field(default=1, ge=1)
    match_date: date
    kickoff_time: str = "18:00"
    venue: str = "Main Arena Stadium"
    referee: Optional[str] = None


class MatchUpdate(BaseModel):
    match_date: Optional[date] = None
    kickoff_time: Optional[str] = None
    venue: Optional[str] = None
    referee: Optional[str] = None
    status: Optional[str] = None
    home_score: Optional[int] = Field(default=None, ge=0)
    away_score: Optional[int] = Field(default=None, ge=0)
    home_penalties: Optional[int] = Field(default=None, ge=0)
    away_penalties: Optional[int] = Field(default=None, ge=0)
    minute_elapsed: Optional[int] = Field(default=None, ge=0, le=130)
    motm_player_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None


class MatchEventCreate(BaseModel):
    team_id: uuid.UUID
    player_id: Optional[uuid.UUID] = None
    assist_player_id: Optional[uuid.UUID] = None
    secondary_player_id: Optional[uuid.UUID] = None
    event_type: str  # GOAL, PENALTY, OWN_GOAL, YELLOW_CARD, RED_CARD, SUBSTITUTION, SAVE, MOTM
    minute: int = Field(default=1, ge=1, le=130)
    description: Optional[str] = None


class FixtureGenerateRequest(BaseModel):
    tournament_id: uuid.UUID
    mode: str = "AUTO"  # LEAGUE, GROUP, KNOCKOUT, AUTO
    start_date: Optional[date] = None
    days_between_rounds: int = Field(default=2, ge=1, le=30)
    double_round_robin: bool = False
