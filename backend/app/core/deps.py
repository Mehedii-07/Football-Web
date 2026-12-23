from typing import Callable, Optional
import uuid
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.auth_audit import ActivityLog, AuditLog, User

bearer_scheme = HTTPBearer(auto_error=False)

ROLE_SUPER_ADMIN = "SUPER_ADMIN"
ROLE_TOURNAMENT_ADMIN = "TOURNAMENT_ADMIN"
ROLE_TEAM_MANAGER = "TEAM_MANAGER"
ROLE_PUBLIC_VIEWER = "PUBLIC_VIEWER"

ADMIN_ROLES = {ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN}


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    try:
        payload = decode_access_token(credentials.credentials)
        if payload.get("type") != "access":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
        user_id = uuid.UUID(payload["sub"])
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not credentials or not credentials.credentials:
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        if payload.get("type") != "access":
            return None
        user_id = uuid.UUID(payload["sub"])
        return db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    except Exception:
        return None


def require_roles(*allowed_roles: str) -> Callable[[User], User]:
    def _checker(user: User = Depends(get_current_user)) -> User:
        role_name = user.role.name if user.role else ""
        if role_name not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires one of roles: {', '.join(allowed_roles)}",
            )
        return user

    return _checker


def assert_tournament_access(user: User, tournament_id: uuid.UUID) -> None:
    role_name = user.role.name if user.role else ""
    if role_name == ROLE_SUPER_ADMIN:
        return
    if role_name == ROLE_TOURNAMENT_ADMIN:
        if user.assigned_tournament_id and user.assigned_tournament_id != tournament_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tournament Admin is not assigned to this tournament",
            )
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions for tournament management")


def write_audit_log(
    db: Session,
    *,
    actor: Optional[User],
    action: str,
    resource: str,
    resource_id: Optional[str] = None,
    before_state: Optional[dict] = None,
    after_state: Optional[dict] = None,
    request: Optional[Request] = None,
    status_label: str = "success",
) -> None:
    ip = request.client.host if request and request.client else None
    entry = AuditLog(
        actor_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        actor_role=actor.role.name if actor and actor.role else None,
        action=action,
        resource=resource,
        resource_id=str(resource_id) if resource_id else None,
        ip_address=ip,
        before_state=before_state,
        after_state=after_state,
        status=status_label,
    )
    db.add(entry)


def write_activity_log(
    db: Session,
    *,
    tournament_id: Optional[uuid.UUID],
    actor: Optional[User],
    action: str,
    entity_type: str,
    entity_id: Optional[str],
    summary: str,
    extra_data: Optional[dict] = None,
) -> None:
    entry = ActivityLog(
        tournament_id=tournament_id,
        actor_id=actor.id if actor else None,
        actor_name=actor.full_name if actor else "System",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else None,
        summary=summary,
        extra_data=extra_data,
    )
    db.add(entry)
