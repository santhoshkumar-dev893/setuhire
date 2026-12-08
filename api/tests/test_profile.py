"""Profile endpoints against a real (throwaway) Postgres database."""

import uuid

from sqlalchemy import text

from tests.conftest import make_token

VALID = {
    "full_name": "Ananya Deshmukh",
    "skills": ["Python", "FastAPI", " python ", "SQL"],
    "target_roles": ["Backend Engineer"],
    "exp_years": 6.5,
    "current_ctc_lpa": 26,
    "expected_ctc_lpa": 32,
    "notice_days": 30,
    "cities": ["Bengaluru", "Pune"],
    "work_modes": ["hybrid", "remote"],
    "digest_opt_in": False,
}


def test_new_user_has_no_profile(db_client, new_user):
    user_id, headers = new_user
    res = db_client.get("/me", headers=headers)
    assert res.status_code == 200
    assert res.json() == {"id": user_id, "email": "a@example.com", "profile": None}


def test_save_then_read_profile(db_client, new_user):
    _, headers = new_user
    res = db_client.put("/me/profile", json=VALID, headers=headers)
    assert res.status_code == 200, res.text
    saved = res.json()
    assert saved["skills"] == ["Python", "FastAPI", "SQL"]  # trimmed, duplicate dropped
    assert saved["onboarded_at"] is not None

    profile = db_client.get("/me", headers=headers).json()["profile"]
    assert profile["expected_ctc_lpa"] == 32
    assert profile["cities"] == ["Bengaluru", "Pune"]


def test_update_keeps_onboarded_at(db_client, new_user):
    _, headers = new_user
    first = db_client.put("/me/profile", json=VALID, headers=headers).json()
    second = db_client.put("/me/profile", json={**VALID, "notice_days": 60}, headers=headers).json()
    assert second["notice_days"] == 60
    assert second["onboarded_at"] == first["onboarded_at"]


def test_users_only_see_their_own_profile(db_client, new_user, test_engine):
    _, headers_a = new_user
    db_client.put("/me/profile", json=VALID, headers=headers_a)

    other = str(uuid.uuid4())
    with test_engine.begin() as conn:
        conn.execute(text("INSERT INTO auth.users (id) VALUES (:id)"), {"id": other})
    res = db_client.get("/me", headers={"Authorization": f"Bearer {make_token(other)}"})
    assert res.json()["profile"] is None


def test_rejects_bad_values(db_client, new_user):
    _, headers = new_user
    for bad in [
        {"notice_days": 45},
        {"cities": ["Mumbai"]},
        {"cities": []},
        {"skills": []},
        {"skills": ["   "]},
        {"work_modes": ["wfh"]},
        {"expected_ctc_lpa": -1},
        {"target_roles": ["a", "b", "c", "d", "e", "f"]},
    ]:
        res = db_client.put("/me/profile", json={**VALID, **bad}, headers=headers)
        assert res.status_code == 422, (bad, res.text)


def test_profile_needs_sign_in(db_client):
    assert db_client.get("/me").status_code == 401
    assert db_client.put("/me/profile", json=VALID).status_code == 401


def test_skill_suggestions(db_client, new_user, test_engine):
    _, headers = new_user
    with test_engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO public.skills (skill_name, validation_status) VALUES "
                "('Python','validated'), ('CPython','validated'), ('PyTorch','validated'), "
                "('Pythonic','rejected'), ('Java','validated')"
            )
        )
    res = db_client.get("/skills", params={"q": "pyth"}, headers=headers)
    assert res.json() == ["Python", "CPython"]
    assert db_client.get("/skills", params={"q": "%"}, headers=headers).json() == []
