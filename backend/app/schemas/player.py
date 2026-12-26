from datetime import date, datetime
from typing import Optional
import uuid
from pydantic import BaseModel, Field


VALID_POSITIONS = {"GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST"}
VALID_CATEGORIES = {"CATEGORY_A", "CATEGORY_B", "CATEGORY_C", "CATEGORY_D", "SPECIAL"}


class PlayerCreate(BaseModel):
    tournament_id: uuid.UUID
    full_name: str = Field(..., min_length=2, max_length=160)
    photo_url: Optional[str] = None
    custom_card_url: Optional[str] = None
    date_of_birth: Optional[date] = None
    nationality: str = "International"
    position: str = Field(..., description="GK, CB, LB, RB, CDM, CM, CAM, LW, RW, ST")
    preferred_position: Optional[str] = None
    jersey_number: int = Field(default=10, ge=1, le=99)
    category: str = Field(default="CATEGORY_B")
    base_price: float = Field(default=100000.0, gt=0)
    overall_rating: int = Field(default=78, ge=40, le=99)
    playing_foot: str = Field(default="Right")
    previous_team: Optional[str] = None
    description: Optional[str] = None
    availability_status: str = Field(default="AVAILABLE")
    pace: int = Field(default=75, ge=20, le=99)
    shooting: int = Field(default=72, ge=20, le=99)
    passing: int = Field(default=74, ge=20, le=99)
    dribbling: int = Field(default=75, ge=20, le=99)
    defending: int = Field(default=65, ge=20, le=99)
    physical: int = Field(default=73, ge=20, le=99)


class PlayerUpdate(BaseModel):
    full_name: Optional[str] = None
    photo_url: Optional[str] = None
    custom_card_url: Optional[str] = None
    date_of_birth: Optional[date] = None
    nationality: Optional[str] = None
    position: Optional[str] = None
    preferred_position: Optional[str] = None
    jersey_number: Optional[int] = Field(default=None, ge=1, le=99)
    category: Optional[str] = None
    base_price: Optional[float] = Field(default=None, gt=0)
    overall_rating: Optional[int] = Field(default=None, ge=40, le=99)
    playing_foot: Optional[str] = None
    previous_team: Optional[str] = None
    description: Optional[str] = None
    availability_status: Optional[str] = None
    pace: Optional[int] = Field(default=None, ge=20, le=99)
    shooting: Optional[int] = Field(default=None, ge=20, le=99)
    passing: Optional[int] = Field(default=None, ge=20, le=99)
    dribbling: Optional[int] = Field(default=None, ge=20, le=99)
    defending: Optional[int] = Field(default=None, ge=20, le=99)
    physical: Optional[int] = Field(default=None, ge=20, le=99)


class PlayerCardOut(BaseModel):
    id: uuid.UUID
    player_id: uuid.UUID
    template_tier: str
    png_url: str
    pdf_url: str
    card_version: int
    share_token: str
    is_latest: bool
    created_at: datetime
    model_config = {"from_attributes": True}
