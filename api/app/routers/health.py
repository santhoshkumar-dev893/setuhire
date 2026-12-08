from fastapi import APIRouter
from sqlalchemy import text

from app.db import DB
from app.ratelimit import limiter

router = APIRouter(tags=["health"])


@router.get("/health")
@limiter.exempt  # Render pings this often; never rate-limit it.
def health() -> dict:
    """Cheap check for Render and uptime pings. Doesn't touch the database."""
    return {"status": "ok"}


@router.get("/health/db")
def health_db(db: DB) -> dict:
    """Checks the database connection and that the jobs table is readable."""
    active_jobs = db.execute(
        text("SELECT count(*) FROM public.jobs WHERE is_active AND closed_at IS NULL AND duplicate_of IS NULL")
    ).scalar_one()
    return {"status": "ok", "active_jobs": active_jobs}
