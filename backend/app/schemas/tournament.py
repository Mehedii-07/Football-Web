from datetime import date, datetime
from typing import Optional
import uuid
from pydantic import BaseModel, Field


class TournamentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    logo_url: Optional[str] = None
    description: Optional[str] = None
    start_date: date
    end_date: date
    venue: str = Field(..., min_length=2, max_length=200)
    number_of_teams: int = Field(default=8, ge=2, le=64)
    squad_size: int = Field(default=15, ge=4, le=40)
    format: str = Field(default="LEAGUE")
    auction_budget: float = Field(default=10000000.0, gt=0)
    status: str = Field(default="UPCOMING")
    head_to_head_tiebreaker: bool = True
    rules_config: Optional[dict] = Field(
        default_factory=lambda: {
            "enable_category_budget_cap": True,
            "category_a_share_percent": 33.3333,
            "category_bcd_share_percent": 66.6667,
        }
    )


class TournamentUpdate(BaseModel):
    name: Optional[str] = None
    logo_url: Optional[str] = None
    description: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    venue: Optional[str] = None
    number_of_teams: Optional[int] = Field(default=None, ge=2, le=64)
    squad_size: Optional[int] = Field(default=None, ge=4, le=40)
    format: Optional[str] = None
    auction_budget: Optional[float] = Field(default=None, gt=0)
    status: Optional[str] = None
    head_to_head_tiebreaker: Optional[bool] = None
    rules_config: Optional[dict] = None


class TournamentOut(BaseModel):
    id: uuid.UUID
    name: str
    logo_url: Optional[str] = None
    description: Optional[str] = None
    start_date: date
    end_date: date
    venue: str
    number_of_teams: int
    squad_size: int
    format: str
    auction_budget: float
    status: str
    head_to_head_tiebreaker: bool
    rules_config: Optional[dict] = None
    created_at: datetime
    model_config = {"from_attributes": True}


class TeamCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    short_name: str = Field(..., min_length=2, max_length=10)
    logo_url: Optional[str] = None
    primary_color: str = "#10b981"
    secondary_color: str = "#0f172a"
    owner_name: str = Field(..., min_length=2, max_length=150)
    captain_name: Optional[str] = None
    manager_id: Optional[uuid.UUID] = None
    formation: str = "4-3-3"
    tournament_id: Optional[uuid.UUID] = None
    group_name: Optional[str] = None
    squad_limit: Optional[int] = Field(default=None, ge=1, le=40)
    initial_budget: Optional[float] = Field(default=None, gt=0)


class TeamUpdate(BaseModel):
    name: Optional[str] = None
    short_name: Optional[str] = None
    logo_url: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    owner_name: Optional[str] = None
    captain_name: Optional[str] = None
    manager_id: Optional[uuid.UUID] = None
    formation: Optional[str] = None
    tournament_id: Optional[uuid.UUID] = None
    squad_limit: Optional[int] = Field(default=None, ge=1, le=40)
    initial_budget: Optional[float] = Field(default=None, gt=0)


class FormationUpdate(BaseModel):
    formation: str
    slots: list[dict]  # [{player_id, assigned_slot, is_starter}]
