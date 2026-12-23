from datetime import datetime
from typing import Optional
import uuid
from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=4, max_length=128)


class RegisterRequest(BaseModel):
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=80)
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=6, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str


class RoleOut(BaseModel):
    id: uuid.UUID
    name: str
    display_name: str
    description: Optional[str] = None
    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    full_name: str
    avatar_url: Optional[str] = None
    is_active: bool
    role: RoleOut
    assigned_tournament_id: Optional[uuid.UUID] = None
    managed_team_id: Optional[uuid.UUID] = None
    managed_team_name: Optional[str] = None
    created_at: datetime
    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreateAdmin(BaseModel):
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=80)
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=6, max_length=128)
    role_name: str
    assigned_tournament_id: Optional[uuid.UUID] = None
    team_id: Optional[uuid.UUID] = None


class UserUpdateAdmin(BaseModel):
    full_name: Optional[str] = None
    role_name: Optional[str] = None
    is_active: Optional[bool] = None
    assigned_tournament_id: Optional[uuid.UUID] = None
    team_id: Optional[uuid.UUID] = None


class NotificationOut(BaseModel):
    id: uuid.UUID
    tournament_id: Optional[uuid.UUID] = None
    event_type: str
    title: str
    message: str
    payload: Optional[dict] = None
    is_read: bool
    created_at: datetime
    model_config = {"from_attributes": True}
