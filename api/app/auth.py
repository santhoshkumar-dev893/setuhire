"""Checks the login token that Supabase Auth gives each signed-in user.

The web app sends it as `Authorization: Bearer <token>`. We check its
signature, expiry and audience, then use its `sub` claim as the user id.
The API never sees passwords; Supabase handles those.
"""

import ssl
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated

import certifi
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

AUDIENCE = "authenticated"  # Supabase sets this on signed-in users' tokens.
ASYMMETRIC_ALGORITHMS = ["ES256", "RS256", "EdDSA"]

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    id: str  # Supabase auth user id (UUID)
    email: str | None


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    # Caches the keys in memory so we don't fetch them on every request.
    # Uses certifi's list of trusted certificates, because some Python
    # installs (python.org on macOS) ship without one and fail with
    # CERTIFICATE_VERIFY_FAILED.
    ssl_context = ssl.create_default_context(cafile=certifi.where())
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600, ssl_context=ssl_context)


def decode_token(token: str, settings: Settings) -> dict:
    if settings.supabase_jwt_secret:
        return jwt.decode(token, settings.supabase_jwt_secret, algorithms=["HS256"], audience=AUDIENCE)
    signing_key = _jwks_client(settings.jwks_url).get_signing_key_from_jwt(token)
    return jwt.decode(token, signing_key, algorithms=ASYMMETRIC_ALGORITHMS, audience=AUDIENCE)


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> CurrentUser:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in required")
    try:
        claims = decode_token(credentials.credentials, settings)
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc
    return CurrentUser(id=claims["sub"], email=claims.get("email"))


# Add `user: User` to an endpoint's arguments to require sign-in.
User = Annotated[CurrentUser, Depends(get_current_user)]
