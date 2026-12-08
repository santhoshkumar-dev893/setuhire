"""Shapes of the JSON the API accepts and returns (Pydantic).

FastAPI checks every request body against these. A bad value (say, a
notice period of 45 days) gets a 422 error listing what's wrong, before
our code runs.
"""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# Launch cities. Add more here (and in the web app) when we expand.
City = Literal["Bengaluru", "Hyderabad", "Pune"]
WorkMode = Literal["remote", "hybrid", "onsite"]
# Notice period choices shown in onboarding, in days. 0 = immediate.
NoticeDays = Literal[0, 15, 30, 60, 90]

ShortText = Annotated[str, Field(min_length=1, max_length=60)]


def _clean_list(values: list[str]) -> list[str]:
    """Trim spaces and drop empty items and case-insensitive duplicates, keeping order."""
    seen: set[str] = set()
    out: list[str] = []
    for v in values:
        v = " ".join(v.split())
        if v and v.lower() not in seen:
            seen.add(v.lower())
            out.append(v)
    return out


class ProfileIn(BaseModel):
    """What onboarding sends in PUT /me/profile."""

    full_name: str | None = Field(default=None, max_length=100)
    skills: list[ShortText] = Field(min_length=1, max_length=50)
    target_roles: list[ShortText] = Field(default_factory=list, max_length=5)
    exp_years: float = Field(ge=0, le=50)
    current_ctc_lpa: float | None = Field(default=None, ge=0, le=500)
    expected_ctc_lpa: float = Field(ge=0, le=500)
    notice_days: NoticeDays
    cities: list[City] = Field(min_length=1)
    work_modes: list[WorkMode] = Field(min_length=1)
    digest_opt_in: bool = False

    @field_validator("skills", "target_roles")
    @classmethod
    def tidy(cls, values: list[str]) -> list[str]:
        return _clean_list(values)

    @field_validator("cities", "work_modes")
    @classmethod
    def unique(cls, values: list[str]) -> list[str]:
        return list(dict.fromkeys(values))

    @model_validator(mode="after")
    def skills_not_blank(self) -> "ProfileIn":
        if not self.skills:
            raise ValueError("Add at least one skill")
        return self


class ProfileOut(BaseModel):
    """A saved profile, as GET /me returns it."""

    model_config = ConfigDict(from_attributes=True)

    full_name: str | None
    skills: list[str]
    target_roles: list[str]
    exp_years: float | None
    current_ctc_lpa: float | None
    expected_ctc_lpa: float | None
    notice_days: int | None
    cities: list[str]
    work_modes: list[str]
    digest_opt_in: bool
    onboarded_at: datetime | None
    updated_at: datetime


class MeOut(BaseModel):
    id: str
    email: str | None
    profile: ProfileOut | None


# ------------------------------------------------------------------ jobs


class PillarOut(BaseModel):
    score: int  # 0-100
    reason: str


MatchLabel = Literal["great", "good", "stretch"]
# Where an application stands. The user changes it from the Applied page.
AppStatus = Literal["applied", "interviewing", "offer", "rejected", "withdrawn"]


class JobCard(BaseModel):
    """One job in the Matched Jobs list (and the Saved and Applied pages)."""

    job_id: str
    title: str
    company: str | None
    location: str | None  # as the post wrote it, e.g. "Bengaluru, Karnataka, India"
    city: str | None
    work_mode: str | None
    provider: str | None  # greenhouse | lever | ashby | adzuna
    apply_url: str | None
    ctc_min_lpa: float | None
    ctc_max_lpa: float | None
    exp_min_years: float | None
    exp_max_years: float | None
    notice_period_days: int | None
    posted_at: datetime | None
    is_new: bool  # collected in the last 24 hours
    score: int
    label: MatchLabel
    skills: PillarOut
    ctc_notice: PillarOut
    location_exp: PillarOut
    # Still open on the company's board. Saved and applied jobs can close later.
    is_open: bool = True
    # What this user has done with the job.
    saved_at: datetime | None = None
    hidden_at: datetime | None = None
    applied_at: datetime | None = None
    status: AppStatus | None = None


class JobList(BaseModel):
    jobs: list[JobCard]
    total: int  # matched jobs (before limit/offset)
    scored: int  # active jobs we looked at
    min_score: int
    updated_at: datetime | None  # when the scraper last saw a job
    stale: bool  # updated_at is older than STALE_AFTER_HOURS


class JobDetail(JobCard):
    description: str | None
    department: str | None
    employment_type: str | None
    collected_at: datetime | None
    matched_skills: list[str]
    missing_skills: list[str]


# ------------------------------------------------------------------ saved, hidden, applied


class JobState(BaseModel):
    """What the user has done with one job, returned by the save / hide / apply endpoints."""

    job_id: str
    saved_at: datetime | None
    hidden_at: datetime | None
    applied_at: datetime | None
    status: AppStatus | None


class ApplicationIn(BaseModel):
    """PUT /jobs/{id}/application. Both fields are optional: an empty body marks the job as applied today."""

    status: AppStatus = "applied"
    applied_on: date | None = Field(default=None, description="Defaults to today; can't be in the future")


class TrackedList(BaseModel):
    jobs: list[JobCard]
    total: int


class TrackingSummary(BaseModel):
    """Counts for the sidebar."""

    saved: int
    applied: int
    hidden: int
