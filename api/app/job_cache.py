"""The active jobs, kept in memory between requests.

The scraper adds and closes jobs once a day, but Matched Jobs needs every
active job on each load (it scores them all against the user's profile).
Reading ~800 rows (about 0.5 MB) from Supabase every time took about a second
from India, almost all of it network time. So the rows are read once and
reused for `job_cache_seconds`; each request then only reads the user's own
saved / hidden / applied rows, which are small.

Each API process has its own copy. That's fine: a job that closed a few
minutes ago can still show, and opening it shows it as closed.
"""

import threading
import time
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.orm import Session

# Columns of public.jobs that a job card needs (no description: it's large and
# only the job page shows it).
JOB_COLUMNS = """
    job_id, job_title, company, location, city, cities, work_mode, provider, apply_url,
    ctc_min_lpa, ctc_max_lpa, exp_min_years, exp_max_years, notice_period_days,
    posted_at, scraped_at, last_seen_at, skills, skills_detail,
    left(description, 6000) AS body
"""
ACTIVE = "is_active AND closed_at IS NULL AND duplicate_of IS NULL"


@dataclass(frozen=True)
class Snapshot:
    rows: list[dict]  # one dict per active job, JOB_COLUMNS plus is_open
    updated_at: datetime | None  # newest last_seen_at: when the scraper last ran
    loaded_at: float  # time.monotonic() when read


def match_text(row: Mapping) -> str:
    body = row.get("body") or row.get("description") or ""
    return f"{row.get('job_title') or ''}\n{body}".lower()


_lock = threading.Lock()
_snapshot: Snapshot | None = None


def _load(db: Session) -> Snapshot:
    result = db.execute(text(f"SELECT {JOB_COLUMNS} FROM public.jobs WHERE {ACTIVE}")).mappings().all()
    # match_text: lower-case title + description, prepared once per load so
    # scoring can look for a user's skills in the post's own words.
    rows = [{**r, "is_open": True, "match_text": match_text(r)} for r in result]
    seen = [r["last_seen_at"] for r in rows if r["last_seen_at"] is not None]
    return Snapshot(rows=rows, updated_at=max(seen, default=None), loaded_at=time.monotonic())


def active_jobs(db: Session, max_age_seconds: int) -> Snapshot:
    """The active jobs, read from the database at most once per `max_age_seconds`."""
    global _snapshot
    if max_age_seconds <= 0:
        return _load(db)
    with _lock:
        snap = _snapshot
        if snap is None or time.monotonic() - snap.loaded_at > max_age_seconds:
            snap = _snapshot = _load(db)
        return snap


def clear() -> None:
    """Forget the cached jobs (tests, or after an ingest)."""
    global _snapshot
    with _lock:
        _snapshot = None
