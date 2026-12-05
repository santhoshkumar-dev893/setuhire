"""Rate limiting: caps how many requests one visitor can make per minute.

Uses slowapi. Counts are kept in the API's memory, which is fine while we
run a single API server. With several servers we'd move the counts to Redis
(set RATE_LIMIT_STORAGE_URI=redis://...).

Visitors are told apart by IP address. On Render the real IP arrives in the
X-Forwarded-For header, which uvicorn reads because it starts with
--proxy-headers (see render.yaml).

Limitation: a client can put a fake address in X-Forwarded-For, so this
stops runaway scripts and bugs, not a determined attacker. For that we'd
put Cloudflare (free) in front of the API later.

Sign-in, sign-up and password emails don't pass through this API: Supabase
Auth rate-limits those itself (Supabase dashboard > Authentication > Rate Limits).
"""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.config import get_settings

settings = get_settings()

limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[settings.rate_limit_default],
    storage_uri=settings.rate_limit_storage_uri,
    enabled=settings.rate_limit_enabled,
    headers_enabled=True,  # adds X-RateLimit-* and Retry-After headers
)


def _too_many_requests(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    response = JSONResponse({"detail": "Too many requests. Please slow down and try again shortly."}, status_code=429)
    return request.app.state.limiter._inject_headers(response, request.state.view_rate_limit)


def setup_rate_limiting(app: FastAPI) -> None:
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _too_many_requests)
    app.add_middleware(SlowAPIMiddleware)
