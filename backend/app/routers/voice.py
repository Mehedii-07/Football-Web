import asyncio
from collections import defaultdict
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from app.core.config import settings

router = APIRouter(tags=["Live Voice Call"])


class VoiceRoomManager:
    """Manages WebRTC signaling peers for crystal-clear multi-user live audio rooms."""

    def __init__(self) -> None:
        self._rooms: dict[str, dict[str, dict]] = defaultdict(dict)
        self._lock = asyncio.Lock()

    async def join(self, room_id: str, peer_id: str, name: str, role: str, ws: WebSocket) -> list[dict]:
        await ws.accept()
        async with self._lock:
            existing = [
                {
                    "peer_id": pid,
                    "name": info["name"],
                    "role": info["role"],
                    "muted": info["muted"],
                    "speaking": info["speaking"],
                }
                for pid, info in self._rooms[room_id].items()
                if pid != peer_id
            ]
            self._rooms[room_id][peer_id] = {
                "ws": ws,
                "name": name,
                "role": role,
                "muted": False,
                "speaking": False,
            }
            return existing

    async def leave(self, room_id: str, peer_id: str) -> None:
        async with self._lock:
            if room_id in self._rooms and peer_id in self._rooms[room_id]:
                del self._rooms[room_id][peer_id]
                if not self._rooms[room_id]:
                    del self._rooms[room_id]

    async def send_to_peer(self, room_id: str, target_peer_id: str, payload: dict) -> None:
        async with self._lock:
            target = self._rooms.get(room_id, {}).get(target_peer_id)
            ws = target["ws"] if target else None
        if ws:
            try:
                await ws.send_json(payload)
            except Exception:
                await self.leave(room_id, target_peer_id)

    async def broadcast(self, room_id: str, payload: dict, exclude_peer_id: str | None = None) -> None:
        async with self._lock:
            targets = [
                (pid, info["ws"])
                for pid, info in self._rooms.get(room_id, {}).items()
                if pid != exclude_peer_id
            ]
        dead: list[str] = []
        for pid, ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(pid)
        for pid in dead:
            await self.leave(room_id, pid)

    async def update_state(self, room_id: str, peer_id: str, muted: bool | None = None, speaking: bool | None = None) -> None:
        async with self._lock:
            info = self._rooms.get(room_id, {}).get(peer_id)
            if not info:
                return
            if muted is not None:
                info["muted"] = muted
            if speaking is not None:
                info["speaking"] = speaking


voice_manager = VoiceRoomManager()


@router.get("/voice/ice-config")
def get_ice_config():
    """Provides STUN + optional TURN servers so WebRTC audio calls stay clear across NATs and mobile networks."""
    ice_servers: list[dict] = [
        {"urls": "stun:stun.l.google.com:19302"},
        {"urls": "stun:stun1.l.google.com:19302"},
        {"urls": "stun:stun.cloudflare.com:3478"},
        {"urls": "stun:global.stun.twilio.com:3478"},
    ]
    if settings.TURN_URL:
        turn_entry: dict = {"urls": settings.TURN_URL}
        if settings.TURN_USERNAME:
            turn_entry["username"] = settings.TURN_USERNAME
        if settings.TURN_CREDENTIAL:
            turn_entry["credential"] = settings.TURN_CREDENTIAL
        ice_servers.append(turn_entry)
    return {"iceServers": ice_servers}


@router.websocket("/ws/voice/{room_id}")
async def voice_signaling(
    websocket: WebSocket,
    room_id: str,
    peer_id: str = Query(...),
    name: str = Query(default="Spectator"),
    role: str = Query(default="SPECTATOR"),
):
    existing_peers = await voice_manager.join(room_id, peer_id, name[:40], role[:24], websocket)
    try:
        await websocket.send_json({"type": "VOICE_PEERS", "peers": existing_peers})
        await voice_manager.broadcast(
            room_id,
            {
                "type": "VOICE_PEER_JOINED",
                "peer": {"peer_id": peer_id, "name": name[:40], "role": role[:24], "muted": False, "speaking": False},
            },
            exclude_peer_id=peer_id,
        )

        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type in {"OFFER", "ANSWER", "ICE_CANDIDATE"}:
                target = data.get("to")
                if target:
                    await voice_manager.send_to_peer(
                        room_id,
                        target,
                        {**data, "from": peer_id},
                    )
            elif msg_type == "MUTE_STATE":
                muted = bool(data.get("muted", False))
                await voice_manager.update_state(room_id, peer_id, muted=muted)
                await voice_manager.broadcast(
                    room_id,
                    {"type": "MUTE_STATE", "peer_id": peer_id, "muted": muted},
                    exclude_peer_id=peer_id,
                )
            elif msg_type == "SPEAKING_STATE":
                speaking = bool(data.get("speaking", False))
                await voice_manager.update_state(room_id, peer_id, speaking=speaking)
                await voice_manager.broadcast(
                    room_id,
                    {"type": "SPEAKING_STATE", "peer_id": peer_id, "speaking": speaking},
                    exclude_peer_id=peer_id,
                )
            elif msg_type == "PING":
                await websocket.send_json({"type": "PONG"})
    except WebSocketDisconnect:
        await voice_manager.leave(room_id, peer_id)
        await voice_manager.broadcast(room_id, {"type": "VOICE_PEER_LEFT", "peer_id": peer_id})
    except Exception:
        await voice_manager.leave(room_id, peer_id)
        await voice_manager.broadcast(room_id, {"type": "VOICE_PEER_LEFT", "peer_id": peer_id})
