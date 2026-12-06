from fastapi import APIRouter, Query
from sqlalchemy import text

from app.auth import User
from app.db import DB

router = APIRouter(prefix="/skills", tags=["skills"])


@router.get("")
def suggest_skills(user: User, db: DB, q: str = Query(min_length=1, max_length=40)) -> list[str]:
    """Skill suggestions for the onboarding skill box, from the scraper's `skills` table.

    Names starting with what the user typed come first, then names that
    contain it. Skills the scraper marked as rejected are left out.
    """
    rows = db.execute(
        text(
            """
            SELECT skill_name
            FROM public.skills
            WHERE validation_status IS DISTINCT FROM 'rejected'
              AND skill_name ILIKE :contains
            ORDER BY (skill_name ILIKE :prefix) DESC, length(skill_name), skill_name
            LIMIT 10
            """
        ),
        {"contains": f"%{_escape_like(q)}%", "prefix": f"{_escape_like(q)}%"},
    ).scalars()
    return list(rows)


def _escape_like(value: str) -> str:
    """Stop % and _ in the user's text from acting as wildcards."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
