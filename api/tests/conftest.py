"""Shared test helpers.

- `make_token()` signs login tokens with a test key, so no Supabase is needed.
- `db_client` runs tests against a real, throwaway Postgres database. Set
  TEST_DATABASE_URL to use it (CI does); without it, those tests are skipped.
  Example: TEST_DATABASE_URL=postgresql+psycopg://postgres@localhost:5432/postgres
"""

import os
import time
import uuid
from pathlib import Path

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app import auth, job_cache, ratelimit
from app.config import Settings, get_settings
from app.db import get_db
from app.main import app

PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
API_DIR = Path(__file__).resolve().parent.parent


class FakeJwksClient:
    def get_signing_key_from_jwt(self, token):
        return PRIVATE_KEY.public_key()


def make_token(user_id: str, email: str = "a@example.com", **overrides) -> str:
    claims = {"sub": user_id, "email": email, "aud": "authenticated", "exp": int(time.time()) + 300}
    claims.update(overrides)
    return jwt.encode(claims, PRIVATE_KEY, algorithm="ES256")


@pytest.fixture
def fake_supabase_keys(monkeypatch):
    """Make the API trust tokens signed by PRIVATE_KEY."""
    monkeypatch.setattr(auth, "_jwks_client", lambda url: FakeJwksClient())
    # job_cache_seconds=0: tests add and close jobs, and must see that straight away.
    settings = Settings(supabase_url="https://example.supabase.co", job_cache_seconds=0)
    app.dependency_overrides[get_settings] = lambda: settings
    yield
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def fresh_rate_limits():
    """Each test starts with empty rate-limit counts, so a long suite never hits 120/minute."""
    ratelimit.limiter.reset()
    job_cache.clear()
    yield


@pytest.fixture(scope="session")
def test_engine():
    base_url = os.environ.get("TEST_DATABASE_URL")
    if not base_url:
        pytest.skip("TEST_DATABASE_URL not set; skipping database tests")

    # Create a fresh database so tests never touch real data.
    db_name = f"setuhire_test_{uuid.uuid4().hex[:8]}"
    admin = create_engine(base_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{db_name}"'))
    engine = create_engine(make_url(base_url).set(database=db_name))

    # Supabase/scraper stand-ins, then our real migrations in order.
    sql_files = [API_DIR / "tests/sql/supabase_stub.sql", *sorted((API_DIR / "migrations").glob("*.sql"))]
    with engine.begin() as conn:
        for f in sql_files:
            conn.exec_driver_sql(f.read_text())

    yield engine

    engine.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE "{db_name}" WITH (FORCE)'))
    admin.dispose()


@pytest.fixture
def db_client(test_engine, fake_supabase_keys):
    """A TestClient whose API talks to the throwaway database. Tables are emptied after each test."""
    Session = sessionmaker(bind=test_engine, expire_on_commit=False)

    def override_get_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    with test_engine.begin() as conn:
        conn.execute(
            text("TRUNCATE app.user_jobs, app.digest_log, app.profiles, auth.users, public.skills, public.jobs CASCADE")
        )


@pytest.fixture
def new_user(test_engine):
    """Creates a Supabase-style user row and returns (user_id, auth headers)."""
    user_id = str(uuid.uuid4())
    with test_engine.begin() as conn:
        conn.execute(text("INSERT INTO auth.users (id, email) VALUES (:id, 'a@example.com')"), {"id": user_id})
    return user_id, {"Authorization": f"Bearer {make_token(user_id)}"}
