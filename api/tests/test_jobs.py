"""Matched Jobs endpoints against a real (throwaway) Postgres database."""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

PROFILE = {
    "skills": ["Python", "FastAPI", "PostgreSQL"],
    "target_roles": ["Backend Engineer"],
    "exp_years": 5,
    "expected_ctc_lpa": 30,
    "notice_days": 30,
    "cities": ["Bengaluru"],
    "work_modes": ["hybrid", "remote"],
}

NOW = datetime.now(UTC)


def add_job(engine, job_id: str, **cols):
    row = {
        "job_id": job_id,
        "provider": "greenhouse",
        "company": "Acme",
        "job_title": "Backend Engineer",
        "location": "Bengaluru, India",
        "city": "Bengaluru",
        "cities": ["Bengaluru"],
        "work_mode": "hybrid",
        "apply_url": f"https://boards.example.com/{job_id}",
        "description": "## About\nBuild APIs.",
        "skills_detail": [
            {"name": "Python", "requirement": "mandatory"},
            {"name": "Postgres", "requirement": "mandatory"},
        ],
        "ctc_min_lpa": 25,
        "ctc_max_lpa": 35,
        "exp_min_years": 3,
        "exp_max_years": 7,
        "last_seen_at": NOW,
        "scraped_at": NOW,
    }
    row.update(cols)
    for key in ("skills", "skills_detail"):
        if key in row and row[key] is not None:
            row[key] = json.dumps(row[key])
    names = ", ".join(row)
    values = ", ".join("CAST(:skills_detail AS jsonb)" if k == "skills_detail" else f":{k}" for k in row)
    with engine.begin() as conn:
        conn.execute(text(f"INSERT INTO public.jobs ({names}) VALUES ({values})"), row)


@pytest.fixture
def onboarded(db_client, new_user):
    _, headers = new_user
    assert db_client.put("/me/profile", json=PROFILE, headers=headers).status_code == 200
    return headers


def test_jobs_need_sign_in(db_client):
    assert db_client.get("/jobs").status_code == 401


def test_jobs_need_a_profile(db_client, new_user):
    _, headers = new_user
    res = db_client.get("/jobs", headers=headers)
    assert res.status_code == 409
    assert res.json()["detail"] == "profile_required"


def test_list_is_ranked_and_filtered(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:best")
    excel = [{"name": "Excel", "requirement": "mandatory"}]
    add_job(test_engine, "gh:ok", job_title="Data Analyst", skills_detail=excel, ctc_min_lpa=None, ctc_max_lpa=None)
    add_job(test_engine, "gh:pune", cities=["Pune"], city="Pune", work_mode="onsite")  # wrong city
    add_job(test_engine, "gh:remote", cities=["Pune"], city="Pune", work_mode="remote")  # remote: fine
    add_job(test_engine, "gh:closed", closed_at=NOW)
    add_job(test_engine, "gh:dupe", duplicate_of="gh:best")
    add_job(test_engine, "gh:inactive", is_active=False)

    res = db_client.get("/jobs", params={"min_score": 0}, headers=onboarded)
    assert res.status_code == 200, res.text
    body = res.json()
    ids = [j["job_id"] for j in body["jobs"]]
    assert ids[0] in ("gh:best", "gh:remote")
    assert set(ids) == {"gh:best", "gh:remote", "gh:ok"}
    assert ids[-1] == "gh:ok"
    assert body["scored"] == 4  # active, not closed, not duplicate
    assert body["stale"] is False

    best = body["jobs"][0]
    assert best["score"] >= 90
    assert set(best) >= {"skills", "ctc_notice", "location_exp", "apply_url", "is_new"}
    assert best["is_new"] is True
    assert "description" not in best  # list stays small


def test_default_floor_hides_weak_matches(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:best")
    sales = [{"name": "Salesforce", "requirement": "mandatory"}]
    add_job(
        test_engine,
        "gh:weak",
        job_title="Sales Manager",
        skills_detail=sales,
        ctc_min_lpa=8,
        ctc_max_lpa=10,
        exp_min_years=12,
        exp_max_years=15,
    )
    body = db_client.get("/jobs", headers=onboarded).json()
    assert [j["job_id"] for j in body["jobs"]] == ["gh:best"]
    assert body["min_score"] == 50


def test_search_and_paging(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:a", company="Razorpay")
    add_job(test_engine, "gh:b", company="Swiggy")
    add_job(test_engine, "gh:c", company="Swiggy Instamart")

    body = db_client.get("/jobs", params={"q": "swiggy"}, headers=onboarded).json()
    assert {j["job_id"] for j in body["jobs"]} == {"gh:b", "gh:c"}

    page = db_client.get("/jobs", params={"limit": 2, "offset": 2}, headers=onboarded).json()
    assert page["total"] == 3
    assert len(page["jobs"]) == 1

    # % is treated as text, not a wildcard
    assert db_client.get("/jobs", params={"q": "%"}, headers=onboarded).json()["total"] == 0


def test_stale_when_scraper_is_late(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:old", last_seen_at=NOW - timedelta(hours=48), scraped_at=NOW - timedelta(hours=48))
    body = db_client.get("/jobs", headers=onboarded).json()
    assert body["stale"] is True
    assert body["jobs"][0]["is_new"] is False


def test_plain_skill_names_still_work(db_client, onboarded, test_engine):
    # Older rows have only `skills` (names), no `skills_detail`.
    add_job(test_engine, "gh:old-shape", skills_detail=None, skills=["Python", "FastAPI"])
    job = db_client.get("/jobs", headers=onboarded).json()["jobs"][0]
    assert job["skills"]["score"] == 100


def test_job_details(db_client, onboarded, test_engine):
    add_job(test_engine, "greenhouse:123", notice_period_days=30, department="Engineering")
    res = db_client.get("/jobs/greenhouse:123", headers=onboarded)
    assert res.status_code == 200, res.text
    job = res.json()
    assert job["description"].startswith("## About")
    assert job["matched_skills"] == ["Python", "Postgres"]
    assert job["missing_skills"] == []
    assert "fits" in job["ctc_notice"]["reason"]
    assert job["department"] == "Engineering"


def test_job_details_not_found(db_client, onboarded):
    assert db_client.get("/jobs/nope:1", headers=onboarded).status_code == 404


def test_job_list_is_cached_but_user_state_is_not(db_client, onboarded, test_engine):
    from app.config import Settings, get_settings
    from app.main import app

    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co", job_cache_seconds=300
    )
    add_job(test_engine, "gh:cache-1")
    assert [j["job_id"] for j in db_client.get("/jobs", headers=onboarded).json()["jobs"]] == ["gh:cache-1"]

    # A job added after the first load waits for the cache to expire...
    add_job(test_engine, "gh:cache-2")
    assert db_client.get("/jobs", headers=onboarded).json()["total"] == 1

    # ...but saving and hiding show up straight away.
    assert db_client.put("/jobs/gh:cache-1/save", headers=onboarded).status_code == 200
    assert db_client.get("/jobs", headers=onboarded).json()["jobs"][0]["saved_at"] is not None
    assert db_client.put("/jobs/gh:cache-1/hide", headers=onboarded).status_code == 200
    assert db_client.get("/jobs", headers=onboarded).json()["total"] == 0
