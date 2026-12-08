"""Save, hide and track applications.

Each user has at most one row per job in app.user_jobs:
- saved_at:   the user bookmarked the job (Saved page)
- hidden_at:  "Not interested"; the job leaves Matched Jobs until un-hidden
- applied_at + status: the Applied page tracker

A row is deleted once nothing is left on it, so the table only holds jobs
the user actually did something with.
"""

import csv
import io
from datetime import UTC, date, datetime, time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import User
from app.config import Settings, get_settings
from app.db import DB
from app.routers.jobs import CARD_COLUMNS, JOBS_WITH_STATE, card, load_profile
from app.routers.skills import escape_like
from app.schemas import ApplicationIn, JobState, TrackedList, TrackingSummary

router = APIRouter(tags=["saved and applied"])

STATE_COLUMNS = "job_id, saved_at, hidden_at, applied_at, status"


def _require_job(db: Session, job_id: str) -> None:
    if db.execute(text("SELECT 1 FROM public.jobs WHERE job_id = :id"), {"id": job_id}).first() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")


def _upsert(db: Session, user_id: str, job_id: str, set_sql: str, params: dict | None = None) -> JobState:
    """Create the user's row for this job if needed, then apply `set_sql` to it."""
    _require_job(db, job_id)
    p = {"uid": user_id, "jid": job_id, **(params or {})}
    db.execute(
        text(
            "INSERT INTO app.user_jobs (user_id, job_id) VALUES (CAST(:uid AS uuid), :jid) "
            "ON CONFLICT (user_id, job_id) DO NOTHING"
        ),
        p,
    )
    row = (
        db.execute(
            text(
                f"UPDATE app.user_jobs SET {set_sql}, updated_at = now() "
                f"WHERE user_id = CAST(:uid AS uuid) AND job_id = :jid RETURNING {STATE_COLUMNS}"
            ),
            p,
        )
        .mappings()
        .one()
    )
    db.commit()
    return JobState(**row)


def _clear(db: Session, user_id: str, job_id: str, set_sql: str) -> JobState:
    """Undo one action. Deletes the row when nothing is left on it."""
    p = {"uid": user_id, "jid": job_id}
    row = (
        db.execute(
            text(
                f"UPDATE app.user_jobs SET {set_sql}, updated_at = now() "
                f"WHERE user_id = CAST(:uid AS uuid) AND job_id = :jid RETURNING {STATE_COLUMNS}"
            ),
            p,
        )
        .mappings()
        .first()
    )
    db.execute(
        text(
            "DELETE FROM app.user_jobs WHERE user_id = CAST(:uid AS uuid) AND job_id = :jid "
            "AND saved_at IS NULL AND hidden_at IS NULL AND applied_at IS NULL AND note IS NULL"
        ),
        p,
    )
    db.commit()
    if row is None:
        return JobState(job_id=job_id, saved_at=None, hidden_at=None, applied_at=None, status=None)
    return JobState(**row)


# ------------------------------------------------------------------ actions


@router.put("/jobs/{job_id}/save", response_model=JobState)
def save_job(job_id: str, user: User, db: DB) -> JobState:
    """Bookmark a job. Saving a hidden job un-hides it."""
    return _upsert(db, user.id, job_id, "saved_at = coalesce(saved_at, now()), hidden_at = NULL")


@router.delete("/jobs/{job_id}/save", response_model=JobState)
def unsave_job(job_id: str, user: User, db: DB) -> JobState:
    return _clear(db, user.id, job_id, "saved_at = NULL")


@router.put("/jobs/{job_id}/hide", response_model=JobState)
def hide_job(job_id: str, user: User, db: DB) -> JobState:
    """Mark a job "Not interested": it leaves Matched Jobs, and Saved too."""
    return _upsert(db, user.id, job_id, "hidden_at = coalesce(hidden_at, now()), saved_at = NULL")


@router.delete("/jobs/{job_id}/hide", response_model=JobState)
def unhide_job(job_id: str, user: User, db: DB) -> JobState:
    return _clear(db, user.id, job_id, "hidden_at = NULL")


@router.put("/jobs/{job_id}/application", response_model=JobState)
def set_application(job_id: str, user: User, db: DB, body: ApplicationIn | None = None) -> JobState:
    """Mark a job as applied, or change the application's status or date.

    SetuHire doesn't apply for the user: they apply on the company's site
    and record it here.
    """
    body = body or ApplicationIn()
    applied_at = None
    if body.applied_on is not None:
        if body.applied_on > date.today():
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "applied_on can't be in the future")
        applied_at = datetime.combine(body.applied_on, time(12), tzinfo=UTC)
    return _upsert(
        db,
        user.id,
        job_id,
        "applied_at = coalesce(CAST(:applied_at AS timestamptz), applied_at, now()), "
        "status_changed_at = CASE WHEN status IS DISTINCT FROM :status THEN now() ELSE status_changed_at END, "
        "status = :status, hidden_at = NULL",
        {"applied_at": applied_at, "status": body.status},
    )


@router.delete("/jobs/{job_id}/application", response_model=JobState)
def clear_application(job_id: str, user: User, db: DB) -> JobState:
    """Undo "Mark as applied"."""
    return _clear(db, user.id, job_id, "applied_at = NULL, status = NULL, status_changed_at = NULL")


# ------------------------------------------------------------------ lists

Which = Literal["saved", "hidden", "applied"]
ORDER = {"saved": "uj.saved_at", "hidden": "uj.hidden_at", "applied": "uj.applied_at"}


def _tracked_rows(db: Session, user_id: str, which: Which, q: str | None = None, app_status: str | None = None):
    sql = f"SELECT {CARD_COLUMNS} FROM {JOBS_WITH_STATE} WHERE {ORDER[which]} IS NOT NULL"
    params: dict = {"uid": user_id}
    if q and q.strip():
        sql += " AND (j.job_title ILIKE :q OR j.company ILIKE :q OR j.location ILIKE :q)"
        params["q"] = f"%{escape_like(q.strip())}%"
    if app_status:
        sql += " AND uj.status = :st"
        params["st"] = app_status
    sql += f" ORDER BY {ORDER[which]} DESC"
    return db.execute(text(sql), params).mappings().all()


def _tracked_list(db: Session, user: User, settings: Settings, which: Which, **filters) -> TrackedList:
    profile = load_profile(db, user.id)
    now = datetime.now(UTC)
    rows = _tracked_rows(db, user.id, which, **filters)
    return TrackedList(jobs=[card(r, profile, settings, now) for r in rows], total=len(rows))


SettingsDep = Annotated[Settings, Depends(get_settings)]
SearchQ = Annotated[str | None, Query(max_length=80, description="Search title, company or location")]
StatusQ = Annotated[Literal["applied", "interviewing", "offer", "rejected", "withdrawn"] | None, Query(alias="status")]


@router.get("/me/jobs/summary", response_model=TrackingSummary)
def summary(user: User, db: DB) -> TrackingSummary:
    """Counts for the sidebar badges."""
    row = (
        db.execute(
            text(
                "SELECT count(saved_at) AS saved, count(applied_at) AS applied, count(hidden_at) AS hidden "
                "FROM app.user_jobs WHERE user_id = CAST(:uid AS uuid)"
            ),
            {"uid": user.id},
        )
        .mappings()
        .one()
    )
    return TrackingSummary(**row)


@router.get("/me/jobs/saved", response_model=TrackedList)
def saved_jobs(user: User, db: DB, settings: SettingsDep, q: SearchQ = None) -> TrackedList:
    """Saved jobs, newest first, open and closed (see `is_open`)."""
    return _tracked_list(db, user, settings, "saved", q=q)


@router.get("/me/jobs/hidden", response_model=TrackedList)
def hidden_jobs(user: User, db: DB, settings: SettingsDep) -> TrackedList:
    """Jobs marked "Not interested", so the user can bring one back."""
    return _tracked_list(db, user, settings, "hidden")


@router.get("/me/jobs/applied", response_model=TrackedList)
def applied_jobs(
    user: User, db: DB, settings: SettingsDep, q: SearchQ = None, app_status: StatusQ = None
) -> TrackedList:
    """The application tracker, most recent first."""
    return _tracked_list(db, user, settings, "applied", q=q, app_status=app_status)


def _cell(value) -> str:
    # Stop spreadsheet apps from running a cell as a formula (CSV injection).
    s = "" if value is None else str(value)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


@router.get("/me/jobs/applied.csv", response_class=Response)
def applied_csv(user: User, db: DB, settings: SettingsDep) -> Response:
    """The Applied list as a CSV file (opens in Excel or Google Sheets)."""
    profile = load_profile(db, user.id)
    now = datetime.now(UTC)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Applied on", "Company", "Role", "Location", "Status", "Match %", "Job open", "Link"])
    for r in _tracked_rows(db, user.id, "applied"):
        c = card(r, profile, settings, now)
        w.writerow(
            [
                c.applied_at.date().isoformat() if c.applied_at else "",
                _cell(c.company),
                _cell(c.title),
                _cell(c.location or c.city),
                c.status or "",
                c.score,
                "yes" if c.is_open else "no",
                _cell(c.apply_url),
            ]
        )
    filename = f"setuhire-applications-{date.today().isoformat()}.csv"
    return Response(
        content=out.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
