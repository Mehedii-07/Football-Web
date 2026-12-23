import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import ROLE_PUBLIC_VIEWER, ROLE_SUPER_ADMIN, get_current_user, require_roles, write_audit_log
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)
from app.models.auth_audit import AuditLog, Role, User
from app.models.tournament import Team
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    RoleOut,
    TokenResponse,
    UserCreateAdmin,
    UserOut,
    UserUpdateAdmin,
)

router = APIRouter(tags=["Authentication & Users"])


def _user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    if user.managed_teams:
        out.managed_team_id = user.managed_teams[0].id
        out.managed_team_name = user.managed_teams[0].name
    return out


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ident = payload.email.strip().lower()
    user = (
        db.query(User)
        .filter((func.lower(User.email) == ident) | (func.lower(User.username) == ident))
        .first()
    )
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    role_name = user.role.name if user.role else ROLE_PUBLIC_VIEWER
    access = create_access_token(str(user.id), role_name, {"username": user.username})
    refresh = create_refresh_token(str(user.id), role_name)
    write_audit_log(db, actor=user, action="USER_LOGIN", resource="User", resource_id=str(user.id), request=request)
    db.commit()
    return TokenResponse(access_token=access, refresh_token=refresh, user=_user_out(user))


@router.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter((User.email == payload.email) | (User.username == payload.username)).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email or username already registered")

    viewer_role = db.query(Role).filter(Role.name == ROLE_PUBLIC_VIEWER).first()
    if not viewer_role:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Default role not initialized")

    user = User(
        email=payload.email,
        username=payload.username,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role_id=viewer_role.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    access = create_access_token(str(user.id), viewer_role.name, {"username": user.username})
    refresh = create_refresh_token(str(user.id), viewer_role.name)
    return TokenResponse(access_token=access, refresh_token=refresh, user=UserOut.model_validate(user))


@router.post("/auth/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    try:
        data = decode_refresh_token(payload.refresh_token)
        if data.get("type") != "refresh":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
        user_id = uuid.UUID(data["sub"])
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token")

    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive or not found")

    role_name = user.role.name if user.role else ROLE_PUBLIC_VIEWER
    access = create_access_token(str(user.id), role_name, {"username": user.username})
    refresh = create_refresh_token(str(user.id), role_name)
    return TokenResponse(access_token=access, refresh_token=refresh, user=UserOut.model_validate(user))


@router.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return _user_out(current_user)


@router.get("/roles", response_model=list[RoleOut])
def list_roles(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(Role).order_by(Role.name.asc()).all()


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN, "TOURNAMENT_ADMIN")),
):
    return db.query(User).order_by(User.created_at.desc()).all()


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateAdmin,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN)),
):
    if db.query(User).filter((User.email == payload.email) | (User.username == payload.username)).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email or username already exists")
    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role name")
    user = User(
        email=payload.email,
        username=payload.username,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role_id=role.id,
        assigned_tournament_id=payload.assigned_tournament_id,
    )
    db.add(user)
    db.flush()
    if payload.team_id:
        tm = db.query(Team).filter(Team.id == payload.team_id).first()
        if tm:
            tm.manager_id = user.id
    write_audit_log(db, actor=actor, action="USER_CREATED", resource="User", after_state={"email": payload.email, "role": role.name})
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdateAdmin,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles(ROLE_SUPER_ADMIN)),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.assigned_tournament_id is not None:
        user.assigned_tournament_id = payload.assigned_tournament_id
    if payload.role_name is not None:
        role = db.query(Role).filter(Role.name == payload.role_name).first()
        if not role:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role")
        user.role_id = role.id
    if payload.team_id is not None:
        db.query(Team).filter(Team.manager_id == user.id).update({"manager_id": None})
        tm = db.query(Team).filter(Team.id == payload.team_id).first()
        if tm:
            tm.manager_id = user.id

    write_audit_log(db, actor=actor, action="USER_UPDATED", resource="User", resource_id=str(user.id))
    db.commit()
    db.refresh(user)
    return user


@router.get("/audit-logs")
def get_audit_logs(
    limit: int = 50,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN)),
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 200)).all()
    return [
        {
            "id": str(l.id),
            "actor_email": l.actor_email,
            "actor_role": l.actor_role,
            "action": l.action,
            "resource": l.resource,
            "resource_id": l.resource_id,
            "status": l.status,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]
