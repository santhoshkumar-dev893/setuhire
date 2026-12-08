"""Matched Jobs: the scraper's jobs, scored against the signed-in user's profile.

Scores are worked out on every request (see app/scoring.py) instead of
being stored. With a few thousand active jobs this takes milliseconds,
and there's no score table to keep in sync when a profile or a job changes.
"""

import json
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.engine import RowMapping

from app.auth import User
from app.config import Settings, get_settings
from app.db import DB
from app.models import Profile
from app.routers.skills import escape_like
from app.schemas import JobCard, JobDetail, JobList, PillarOut
from app.scoring import JobFacts, Match, ProfileFacts, is_eligible, score

router = APIRouter(prefix="/jobs", tags=["jobs"])

# Only jobs the scraper says are still open and aren't duplicates of another post.
ACTIVE = "is_active AND closed_at IS NULL AND duplicate_of IS NULL"

CARD_COLUMNS = """
    job_id, job_title, company, location, city, cities, work_mode, provider, apply_url,
    ctc_min_lpa, ctc_max_lpa, exp_min_years, exp_max_years, notice_period_days,
    posted_at, scraped_at, last_seen_at, skills, skills_detail
"""


def _load_profile(db, user_id: str) -> ProfileFacts:
    p = db.get(Profile, UUID(user_id))
    if p is None or p.onboarded_at is None:
        # The web app sends the user to onboarding when it sees this.
        raise HTTPException(status.HTTP_409_CONFLICT, "profile_required")
    return ProfileFacts(
        skills=p.skills or [],
        target_roles=p.target_roles or [],
        exp_years=float(p.exp_years) if p.exp_years is not None else None,
        expected_ctc_lpa=float(p.expected_ctc_lpa) if p.expected_ctc_lpa is not None else None,
        notice_days=p.notice_days,
        cities=p.cities or [],
        work_modes=p.work_modes or [],
    )


def _num(x) -> float | None:
    return float(x) if x is not None else None


def _plain_skills(raw) -> list[str]:
    # The scraper stores `skills` as JSON text ('["python", "sql"]'), not a list.
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            raw = [part.strip() for part in raw.split(",")]
    if not isinstance(raw, list):
        return []
    return [s for s in raw if isinstance(s, str) and s.strip()]


def _job_facts(row: RowMapping) -> JobFacts:
    # skills_detail has the requirement level (mandatory, preferred...);
    # older rows only have plain names in `skills`.
    detail = row["skills_detail"]
    if isinstance(detail, list) and detail:
        skills = [d for d in detail if isinstance(d, dict) and d.get("name")]
    else:
        skills = [{"name": s, "requirement": "unspecified"} for s in _plain_skills(row["skills"])]
    cities = list(row["cities"] or ([row["city"]] if row["city"] else []))
    return JobFacts(
        title=row["job_title"] or "",
        skills=skills,
        ctc_min_lpa=_num(row["ctc_min_lpa"]),
        ctc_max_lpa=_num(row["ctc_max_lpa"]),
        exp_min_years=_num(row["exp_min_years"]),
        exp_max_years=_num(row["exp_max_years"]),
        notice_period_days=row["notice_period_days"],
        cities=cities,
        work_mode=row["work_mode"],
    )


def _pct(x: float) -> int:
    return round(x * 100)


def _card_fields(row: RowMapping, m: Match, now: datetime) -> dict:
    collected = row["scraped_at"]
    return dict(
        job_id=row["job_id"],
        title=row["job_title"] or "Untitled role",
        company=row["company"],
        location=row["location"],
        city=row["city"],
        work_mode=row["work_mode"],
        provider=row["provider"],
        apply_url=row["apply_url"],
        ctc_min_lpa=_num(row["ctc_min_lpa"]),
        ctc_max_lpa=_num(row["ctc_max_lpa"]),
        exp_min_years=_num(row["exp_min_years"]),
        exp_max_years=_num(row["exp_max_years"]),
        notice_period_days=row["notice_period_days"],
        posted_at=row["posted_at"],
        is_new=bool(collected and collected > now - timedelta(hours=24)),
        score=m.total,
        skills=PillarOut(score=_pct(m.skills.score), reason=m.skills.reason),
        ctc_notice=PillarOut(score=_pct(m.ctc_notice.score), reason=m.ctc_notice.reason),
        location_exp=PillarOut(score=_pct(m.location_exp.score), reason=m.location_exp.reason),
    )


@router.get("", response_model=JobList)
def list_jobs(
    user: User,
    db: DB,
    settings: Annotated[Settings, Depends(get_settings)],
    q: Annotated[str | None, Query(max_length=80, description="Search title, company or location")] = None,
    min_score: Annotated[int | None, Query(ge=0, le=100)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> JobList:
    """Active jobs the user can take, best match first."""
    profile = _load_profile(db, user.id)
    floor = settings.min_match_score if min_score is None else min_score

    sql = f"SELECT {CARD_COLUMNS} FROM public.jobs WHERE {ACTIVE}"
    params: dict = {}
    if q and q.strip():
        sql += " AND (job_title ILIKE :q OR company ILIKE :q OR location ILIKE :q)"
        params["q"] = f"%{escape_like(q.strip())}%"
    rows = db.execute(text(sql), params).mappings().all()

    now = datetime.now(UTC)
    scored = []
    for row in rows:
        facts = _job_facts(row)
        if not is_eligible(profile, facts):
            continue
        m = score(profile, facts, settings.score_weights)
        if m.total >= floor:
            scored.append((m.total, row["posted_at"] or row["scraped_at"] or now, row, m))
    # Best score first; newer posts first among equal scores.
    scored.sort(key=lambda t: (t[0], t[1]), reverse=True)

    updated_at = db.execute(text(f"SELECT max(last_seen_at) FROM public.jobs WHERE {ACTIVE}")).scalar_one()
    page = scored[offset : offset + limit]
    return JobList(
        jobs=[JobCard(**_card_fields(row, m, now)) for _, _, row, m in page],
        total=len(scored),
        scored=len(rows),
        min_score=floor,
        updated_at=updated_at,
        stale=updated_at is None or updated_at < now - timedelta(hours=settings.stale_after_hours),
    )


@router.get("/{job_id}", response_model=JobDetail)
def get_job(job_id: str, user: User, db: DB, settings: Annotated[Settings, Depends(get_settings)]) -> JobDetail:
    """One job with its full description and score breakdown.

    Closed jobs are still returned (a user may open a saved job after it
    closed); `apply_url` is the original post either way.
    """
    profile = _load_profile(db, user.id)
    row = (
        db.execute(
            text(
                f"SELECT {CARD_COLUMNS}, description, department, employment_type FROM public.jobs WHERE job_id = :id"
            ),
            {"id": job_id},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    m = score(profile, _job_facts(row), settings.score_weights)
    return JobDetail(
        **_card_fields(row, m, datetime.now(UTC)),
        description=row["description"],
        department=row["department"],
        employment_type=row["employment_type"],
        collected_at=row["last_seen_at"] or row["scraped_at"],
        matched_skills=m.matched_skills,
        missing_skills=m.missing_skills,
    )
