"""Shapes of the JSON the API accepts and returns (Pydantic).

FastAPI checks every request body against these. A bad value (say, a
notice period of 45 days) gets a 422 error listing what's wrong, before
our code runs.
"""

from datetime import datetime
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
