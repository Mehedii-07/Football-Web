from collections import defaultdict, deque
import time
from threading import Lock
from fastapi import HTTPException, status
from app.core.config import settings


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding window rate limiter for sensitive endpoints (e.g. bidding)."""

    def __init__(self, max_requests: int, window_seconds: int):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many bid requests in a short window. Please wait a moment.",
                )
            q.append(now)


bid_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.BID_RATE_LIMIT_MAX_REQUESTS,
    window_seconds=settings.BID_RATE_LIMIT_WINDOW_SECONDS,
)
