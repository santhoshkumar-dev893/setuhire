"""Matched Jobs: the scraper's jobs, scored against the signed-in user's profile.

Scores are worked out on every request (see app/scoring.py) instead of
being stored. With a few thousand active jobs this takes milliseconds,
and there's no score table to keep in sync when a profile or a job changes.
"""

import json
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text

from app import job_cache
from app.auth import User
from app.config import Settings, get_settings
from app.db import DB
from app.models import Profile
from app.schemas import JobCard, JobDetail, JobList, PillarOut
from app.scoring import JobFacts, Match, ProfileFacts, is_eligible, score

router = APIRouter(prefix="/jobs", tags=["jobs"])

# A job the user hasn't saved, hidden or applied to.
NO_STATE = {"saved_at": None, "hidden_at": None, "applied_at": None, "status": None}

# Only jobs the scraper says are still open, with `j` as the jobs table's alias.
ACTIVE_J = "j.is_active AND j.closed_at IS NULL AND j.duplicate_of IS NULL"

CARD_COLUMNS = """
    j.job_id, j.job_title, j.company, j.location, j.city, j.cities, j.work_mode, j.provider, j.apply_url,
    j.ctc_min_lpa, j.ctc_max_lpa, j.exp_min_years, j.exp_max_years, j.notice_period_days,
    j.posted_at, j.scraped_at, j.last_seen_at, j.skills, j.skills_detail,
    left(j.description, 6000) AS body,
    (j.is_active AND j.closed_at IS NULL) AS is_open,
    uj.saved_at, uj.hidden_at, uj.applied_at, uj.status
"""

# The jobs table joined to this user's saved / hidden / applied row, if any.
JOBS_WITH_STATE = """
    public.jobs j
    LEFT JOIN app.user_jobs uj ON uj.job_id = j.job_id AND uj.user_id = CAST(:uid AS uuid)
"""


def load_profile(db, user_id: str) -> ProfileFacts:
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


def _job_facts(row: Mapping) -> JobFacts:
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
        text=row.get("match_text") or job_cache.match_text(row),
    )


def _pct(x: float) -> int:
    return round(x * 100)


def _card_fields(row: Mapping, m: Match, now: datetime, settings: Settings) -> dict:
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
        label=settings.match_label(m.total),
        skills=PillarOut(score=_pct(m.skills.score), reason=m.skills.reason),
        ctc_notice=PillarOut(score=_pct(m.ctc_notice.score), reason=m.ctc_notice.reason),
        location_exp=PillarOut(score=_pct(m.location_exp.score), reason=m.location_exp.reason),
        is_open=bool(row["is_open"]),
        saved_at=row["saved_at"],
        hidden_at=row["hidden_at"],
        applied_at=row["applied_at"],
        status=row["status"],
    )


def card(row: Mapping, profile: ProfileFacts, settings: Settings, now: datetime) -> JobCard:
    """Score one jobs row (selected with CARD_COLUMNS) and turn it into a card."""
    m = score(profile, _job_facts(row), settings.score_weights)
    return JobCard(**_card_fields(row, m, now, settings))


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
    profile = load_profile(db, user.id)
    floor = settings.min_match_score if min_score is None else min_score
    jobs = job_cache.active_jobs(db, settings.job_cache_seconds)

    # This user's saved / hidden / applied state (a few rows at most).
    state = {
        r["job_id"]: r
        for r in db.execute(
            text(
                "SELECT job_id, saved_at, hidden_at, applied_at, status"
                " FROM app.user_jobs WHERE user_id = CAST(:uid AS uuid)"
            ),
            {"uid": user.id},
        ).mappings()
    }
    needle = q.strip().casefold() if q and q.strip() else None

    now = datetime.now(UTC)
    scored = []
    considered = 0
    for job in jobs.rows:
        mine = state.get(job["job_id"])
        # Jobs the user hid ("Not interested") are left out.
        if mine is not None and mine["hidden_at"] is not None:
            continue
        if needle and not any(needle in (job[k] or "").casefold() for k in ("job_title", "company", "location")):
            continue
        considered += 1
        facts = _job_facts(job)
        if not is_eligible(profile, facts):
            continue
        m = score(profile, facts, settings.score_weights)
        if m.total >= floor:
            row = {**job, **(mine or NO_STATE)}
            scored.append((m.total, job["posted_at"] or job["scraped_at"] or now, row, m))
    # Best score first; newer posts first among equal scores.
    scored.sort(key=lambda t: (t[0], t[1]), reverse=True)

    updated_at = jobs.updated_at
    page = scored[offset : offset + limit]
    return JobList(
        jobs=[JobCard(**_card_fields(row, m, now, settings)) for _, _, row, m in page],
        total=len(scored),
        scored=considered,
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
    profile = load_profile(db, user.id)
    row = (
        db.execute(
            text(
                f"SELECT {CARD_COLUMNS}, j.description, j.department, j.employment_type"
                f" FROM {JOBS_WITH_STATE} WHERE j.job_id = :id"
            ),
            {"id": job_id, "uid": user.id},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    m = score(profile, _job_facts(row), settings.score_weights)
    return JobDetail(
        **_card_fields(row, m, datetime.now(UTC), settings),
        description=row["description"],
        department=row["department"],
        employment_type=row["employment_type"],
        collected_at=row["last_seen_at"] or row["scraped_at"],
        matched_skills=m.matched_skills,
        missing_skills=m.missing_skills,
    )
