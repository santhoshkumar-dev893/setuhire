"""Save, hide and application tracking, against a real (throwaway) Postgres database."""

import csv
import io
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import text

from tests.conftest import make_token
from tests.test_jobs import PROFILE, add_job


@pytest.fixture
def onboarded(db_client, new_user):
    _, headers = new_user
    assert db_client.put("/me/profile", json=PROFILE, headers=headers).status_code == 200
    return headers


def user_job_rows(engine) -> int:
    with engine.connect() as conn:
        return conn.execute(text("SELECT count(*) FROM app.user_jobs")).scalar_one()


def test_actions_need_sign_in(db_client):
    assert db_client.put("/jobs/gh:1/save").status_code == 401
    assert db_client.get("/me/jobs/saved").status_code == 401
    assert db_client.get("/me/jobs/applied.csv").status_code == 401


def test_unknown_job_is_404(db_client, onboarded):
    assert db_client.put("/jobs/gh:nope/save", headers=onboarded).status_code == 404
    assert db_client.put("/jobs/gh:nope/application", headers=onboarded).status_code == 404


def test_save_and_unsave(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    res = db_client.put("/jobs/gh:1/save", headers=onboarded)
    assert res.status_code == 200
    first = res.json()["saved_at"]
    assert first
    # Saving twice keeps the first time.
    assert db_client.put("/jobs/gh:1/save", headers=onboarded).json()["saved_at"] == first

    listed = db_client.get("/jobs", headers=onboarded).json()["jobs"][0]
    assert listed["saved_at"] == first

    saved = db_client.get("/me/jobs/saved", headers=onboarded).json()
    assert saved["total"] == 1 and saved["jobs"][0]["job_id"] == "gh:1"

    res = db_client.delete("/jobs/gh:1/save", headers=onboarded)
    assert res.status_code == 200 and res.json()["saved_at"] is None
    # Nothing left on the row, so it's gone.
    assert user_job_rows(test_engine) == 0
    # Undoing again is harmless.
    assert db_client.delete("/jobs/gh:1/save", headers=onboarded).status_code == 200


def test_hide_removes_job_from_matches(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    add_job(test_engine, "gh:2")
    db_client.put("/jobs/gh:1/save", headers=onboarded)

    state = db_client.put("/jobs/gh:1/hide", headers=onboarded).json()
    assert state["hidden_at"] and state["saved_at"] is None  # hiding also un-saves

    ids = [j["job_id"] for j in db_client.get("/jobs", headers=onboarded).json()["jobs"]]
    assert ids == ["gh:2"]
    hidden = db_client.get("/me/jobs/hidden", headers=onboarded).json()
    assert [j["job_id"] for j in hidden["jobs"]] == ["gh:1"]

    db_client.delete("/jobs/gh:1/hide", headers=onboarded)
    ids = {j["job_id"] for j in db_client.get("/jobs", headers=onboarded).json()["jobs"]}
    assert ids == {"gh:1", "gh:2"}


def test_saving_a_hidden_job_unhides_it(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    db_client.put("/jobs/gh:1/hide", headers=onboarded)
    state = db_client.put("/jobs/gh:1/save", headers=onboarded).json()
    assert state["saved_at"] and state["hidden_at"] is None


def test_mark_applied_and_change_status(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    state = db_client.put("/jobs/gh:1/application", headers=onboarded).json()
    assert state["status"] == "applied"
    applied_at = state["applied_at"]
    assert applied_at.startswith(date.today().isoformat())

    state = db_client.put("/jobs/gh:1/application", json={"status": "interviewing"}, headers=onboarded).json()
    assert state["status"] == "interviewing"
    assert state["applied_at"] == applied_at  # the date doesn't move when the status changes

    state = db_client.put("/jobs/gh:1/application", json={"applied_on": "2026-11-30"}, headers=onboarded).json()
    assert state["applied_at"].startswith("2026-11-30")

    # Applied jobs stay in Matched Jobs, marked as applied.
    listed = db_client.get("/jobs", headers=onboarded).json()["jobs"][0]
    assert listed["status"] == "applied" and listed["applied_at"]

    state = db_client.delete("/jobs/gh:1/application", headers=onboarded).json()
    assert state["applied_at"] is None and state["status"] is None
    assert user_job_rows(test_engine) == 0


def test_bad_application_values_are_rejected(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    future = (date.today() + timedelta(days=2)).isoformat()
    assert db_client.put("/jobs/gh:1/application", json={"applied_on": future}, headers=onboarded).status_code == 422
    assert db_client.put("/jobs/gh:1/application", json={"status": "ghosted"}, headers=onboarded).status_code == 422


def test_applied_list_search_filter_and_closed_jobs(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1", company="Acme")
    add_job(test_engine, "gh:2", company="Globex", is_active=False, closed_at=datetime.now(UTC))
    db_client.put("/jobs/gh:1/application", json={"applied_on": "2026-12-01"}, headers=onboarded)
    db_client.put("/jobs/gh:2/application", json={"status": "rejected"}, headers=onboarded)

    res = db_client.get("/me/jobs/applied", headers=onboarded).json()
    assert [j["job_id"] for j in res["jobs"]] == ["gh:2", "gh:1"]  # most recent first
    closed = res["jobs"][0]
    assert closed["is_open"] is False  # the company took it down
    assert res["jobs"][1]["is_open"] is True

    only_rejected = db_client.get("/me/jobs/applied?status=rejected", headers=onboarded).json()
    assert [j["job_id"] for j in only_rejected["jobs"]] == ["gh:2"]
    acme = db_client.get("/me/jobs/applied?q=acme", headers=onboarded).json()
    assert [j["job_id"] for j in acme["jobs"]] == ["gh:1"]


def test_saved_list_keeps_closed_jobs(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    db_client.put("/jobs/gh:1/save", headers=onboarded)
    with test_engine.begin() as conn:
        conn.execute(text("UPDATE public.jobs SET is_active = false, closed_at = now() WHERE job_id = 'gh:1'"))
    saved = db_client.get("/me/jobs/saved", headers=onboarded).json()["jobs"]
    assert saved[0]["job_id"] == "gh:1" and saved[0]["is_open"] is False
    # Closed jobs aren't in Matched Jobs any more.
    assert db_client.get("/jobs", headers=onboarded).json()["jobs"] == []


def test_summary_counts(db_client, onboarded, test_engine):
    for i in range(1, 5):
        add_job(test_engine, f"gh:{i}")
    db_client.put("/jobs/gh:1/save", headers=onboarded)
    db_client.put("/jobs/gh:2/save", headers=onboarded)
    db_client.put("/jobs/gh:2/application", headers=onboarded)
    db_client.put("/jobs/gh:3/hide", headers=onboarded)
    assert db_client.get("/me/jobs/summary", headers=onboarded).json() == {"saved": 2, "applied": 1, "hidden": 1}


def test_users_only_see_their_own_jobs(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    db_client.put("/jobs/gh:1/save", headers=onboarded)

    other = str(uuid.uuid4())
    with test_engine.begin() as conn:
        conn.execute(text("INSERT INTO auth.users (id, email) VALUES (:id, 'b@example.com')"), {"id": other})
    headers = {"Authorization": f"Bearer {make_token(other, 'b@example.com')}"}
    assert db_client.put("/me/profile", json=PROFILE, headers=headers).status_code == 200

    assert db_client.get("/me/jobs/saved", headers=headers).json()["total"] == 0
    assert db_client.get("/jobs", headers=headers).json()["jobs"][0]["saved_at"] is None


def test_applied_csv_export(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1", company='=HYPERLINK("http://evil")', job_title="Backend Engineer")
    db_client.put("/jobs/gh:1/application", json={"applied_on": "2026-12-01", "status": "offer"}, headers=onboarded)

    res = db_client.get("/me/jobs/applied.csv", headers=onboarded)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/csv")
    assert "attachment" in res.headers["content-disposition"]
    rows = list(csv.reader(io.StringIO(res.text)))
    assert rows[0][:3] == ["Applied on", "Company", "Role"]
    assert rows[1][0] == "2026-12-01"
    assert rows[1][1].startswith("'=")  # can't run as a spreadsheet formula
    assert rows[1][4] == "offer"


def test_cards_carry_a_match_label(db_client, onboarded, test_engine):
    add_job(test_engine, "gh:1")
    job = db_client.get("/jobs", headers=onboarded).json()["jobs"][0]
    assert job["label"] in ("great", "good", "stretch")
    expected = "great" if job["score"] >= 80 else "good" if job["score"] >= 65 else "stretch"
    assert job["label"] == expected
