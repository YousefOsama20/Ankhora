"""Password hashing, browser sessions and per-process abuse limits."""

import hashlib
import secrets
import threading
from collections import OrderedDict, deque
from time import monotonic

from fastapi import HTTPException, Request, Response

COOKIE = "gem_quest"
SESSION_SECONDS = 30 * 24 * 60 * 60


def hash_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    key = hashlib.scrypt(
        password.encode(),
        salt=bytes.fromhex(salt),
        n=2**15,
        r=8,
        p=3,
        maxmem=64 * 1024 * 1024,
        dklen=32,
    )
    return f"scrypt-v1${salt}${key.hex()}"


def password_ok(password: str, stored: str | None) -> bool:
    # Also spend the work factor on a missing account.
    candidate = hash_password(password, stored.split("$")[1] if stored else None)
    return secrets.compare_digest(candidate, stored or "")


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_cookie(request: Request, response: Response) -> str:
    token = secrets.token_urlsafe(32)
    response.set_cookie(
        COOKIE,
        token,
        max_age=SESSION_SECONDS,
        secure=request.url.scheme == "https",
        httponly=True,
        samesite="lax",
    )
    return digest(token)


_buckets: OrderedDict[tuple[str, str], deque[float]] = OrderedDict()
_lock = threading.Lock()


def limit(request: Request, action: str, per_minute: int) -> None:
    """Bound expensive calls without writing IPs to the database."""
    key = (request.client.host if request.client else "", action)
    now = monotonic()
    with _lock:
        window = _buckets.setdefault(key, deque())
        _buckets.move_to_end(key)
        if len(_buckets) > 2048:
            _buckets.popitem(last=False)
        while window and window[0] <= now - 60:
            window.popleft()
        if len(window) >= per_minute:
            raise HTTPException(429, "Please wait a minute before trying again.")
        window.append(now)
