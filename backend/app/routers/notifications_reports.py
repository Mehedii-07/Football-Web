from typing import Optional
import uuid
from fastapi import APIRouter, Depends, Query, Response, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN, get_current_user, require_roles
from app.models.auth_audit import Notification, User
from app.schemas.auth import NotificationOut
from app.services.reports import export_report_bytes
from app.services.websocket_manager import ws_manager

router = APIRouter(tags=["Notifications & Reports"])


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    tournament_id: Optional[uuid.UUID] = None,
    limit: int = 30,
    db: Session = Depends(get_db),
):
    q = db.query(Notification)
    if tournament_id:
        q = q.filter((Notification.tournament_id == tournament_id) | (Notification.tournament_id.is_(None)))
    return q.order_by(Notification.created_at.desc()).limit(min(limit, 100)).all()


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    n = db.query(Notification).filter(Notification.id == notification_id).first()
    if n:
        n.is_read = True
        db.commit()
    return {"status": "ok"}


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    db.query(Notification).filter(Notification.is_read.is_(False)).update({"is_read": True})
    db.commit()
    return {"status": "ok"}


@router.get("/reports/{report_type}/export")
def export_report(
    report_type: str,
    tournament_id: uuid.UUID,
    fmt: str = Query(default="pdf", pattern="^(pdf|csv|xlsx)$"),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN, ROLE_TOURNAMENT_ADMIN)),
):
    content, media_type, filename = export_report_bytes(db, tournament_id, report_type, fmt)
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.websocket("/ws/notifications")
async def notifications_websocket(websocket: WebSocket):
    room = "notifications:global"
    await ws_manager.connect(room, websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "PONG"})
    except WebSocketDisconnect:
        await ws_manager.disconnect(room, websocket)
    except Exception:
        await ws_manager.disconnect(room, websocket)
