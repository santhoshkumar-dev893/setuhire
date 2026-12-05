from fastapi import APIRouter

from app.auth import User

router = APIRouter(prefix="/me", tags=["me"])


@router.get("/whoami")
def whoami(user: User) -> dict:
    """Shows who the token belongs to. Handy for testing sign-in end to end."""
    return {"id": user.id, "email": user.email}
