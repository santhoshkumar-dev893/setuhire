from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Request, Response

from app.auth import User
from app.db import DB
from app.models import Profile
from app.ratelimit import limiter
from app.schemas import MeOut, ProfileIn, ProfileOut

router = APIRouter(prefix="/me", tags=["me"])


@router.get("/whoami")
def whoami(user: User) -> dict:
    """Shows who the token belongs to. Handy for testing sign-in end to end."""
    return {"id": user.id, "email": user.email}


@router.get("", response_model=MeOut)
def get_me(user: User, db: DB) -> MeOut:
    """The signed-in user and their profile. `profile` is null until onboarding is done,
    which is how the web app knows to send someone to /onboarding."""
    profile = db.get(Profile, UUID(user.id))
    return MeOut(
        id=user.id,
        email=user.email,
        profile=ProfileOut.model_validate(profile) if profile else None,
    )


@router.put("/profile", response_model=ProfileOut)
@limiter.limit("20/minute")  # tighter than the default: writes are rarer
def save_profile(request: Request, response: Response, body: ProfileIn, user: User, db: DB) -> ProfileOut:
    # `request` and `response` are needed by the rate limiter (it adds X-RateLimit-* headers).
    """Create or update the profile (onboarding and settings).

    "Upsert": the first call creates the row, later calls update it.
    The user id always comes from the token, never from the request body,
    so nobody can write someone else's profile.
    """
    now = datetime.now(UTC)
    profile = db.get(Profile, UUID(user.id))
    if profile is None:
        profile = Profile(user_id=UUID(user.id), onboarded_at=now)
        db.add(profile)
    for field, value in body.model_dump().items():
        setattr(profile, field, value)
    if profile.onboarded_at is None:
        profile.onboarded_at = now
    profile.updated_at = now
    db.commit()
    db.refresh(profile)
    return ProfileOut.model_validate(profile)
