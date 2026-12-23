import asyncio
from collections import defaultdict
from typing import Any
from fastapi import WebSocket


class ConnectionManager:
    """Manages WebSocket connections across auction rooms, live matches, and global notifications."""

    def __init__(self) -> None:
        self._rooms: dict[str, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, room: str, websocket: WebSocket) -> int:
        await websocket.accept()
        async with self._lock:
            self._rooms[room].add(websocket)
            return len(self._rooms[room])

    async def disconnect(self, room: str, websocket: WebSocket) -> int:
        async with self._lock:
            if room in self._rooms and websocket in self._rooms[room]:
                self._rooms[room].remove(websocket)
                count = len(self._rooms[room])
                if not self._rooms[room]:
                    del self._rooms[room]
                return count
            return len(self._rooms.get(room, set()))

    def room_count(self, room: str) -> int:
        return len(self._rooms.get(room, set()))

    async def broadcast(self, room: str, payload: dict[str, Any]) -> None:
        async with self._lock:
            sockets = list(self._rooms.get(room, set()))
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._rooms.get(room, set()).discard(ws)


ws_manager = ConnectionManager()
