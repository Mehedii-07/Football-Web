from typing import Optional
import uuid
from pydantic import BaseModel, Field


class AuctionCreate(BaseModel):
    tournament_id: uuid.UUID
    title: str = Field(..., min_length=2, max_length=180)
    min_bid_increment: float = Field(default=50000.0, gt=0)
    countdown_seconds: int = Field(default=30, ge=5, le=300)
    auto_next_player: bool = False
    player_ids: Optional[list[uuid.UUID]] = None


class StartLotRequest(BaseModel):
    player_id: Optional[uuid.UUID] = None
    auction_player_id: Optional[uuid.UUID] = None


class PlaceBidRequest(BaseModel):
    team_id: uuid.UUID
    amount: Optional[float] = Field(default=None, gt=0)
    allow_tie: bool = False


class TossRequest(BaseModel):
    team_ids: Optional[list[uuid.UUID]] = None


class AuctionSettingsUpdate(BaseModel):
    min_bid_increment: Optional[float] = Field(default=None, gt=0)
    countdown_seconds: Optional[int] = Field(default=None, ge=5, le=300)
    auto_next_player: Optional[bool] = None
    enable_category_budget_cap: Optional[bool] = None
    category_a_share_percent: Optional[float] = Field(default=None, gt=0, le=100)
