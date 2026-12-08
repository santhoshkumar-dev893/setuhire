"""Sign-in tests with tokens we sign ourselves, so no Supabase is needed."""

import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import app
from tests.conftest import make_token

USER_ID = "8f1c2b9e-1111-4a2b-9c3d-000000000001"


@pytest.fixture
def client(fake_supabase_keys):
    return TestClient(app)


def whoami(client, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.get("/me/whoami", headers=headers)


def test_valid_token(client):
    res = whoami(client, make_token(USER_ID))
    assert res.status_code == 200
    assert res.json() == {"id": USER_ID, "email": "a@example.com"}


def test_missing_token(client):
    assert whoami(client).status_code == 401


def test_expired_token(client):
    assert whoami(client, make_token(USER_ID, exp=int(time.time()) - 10)).status_code == 401


def test_wrong_audience(client):
    assert whoami(client, make_token(USER_ID, aud="anon")).status_code == 401


def test_token_signed_by_someone_else(client):
    other_key = ec.generate_private_key(ec.SECP256R1())
    forged = jwt.encode({"sub": USER_ID, "aud": "authenticated", "exp": int(time.time()) + 300}, other_key, "ES256")
    assert whoami(client, forged).status_code == 401


def test_legacy_hs256_secret():
    secret = "x" * 40
    app.dependency_overrides[get_settings] = lambda: Settings(supabase_jwt_secret=secret)
    try:
        token = jwt.encode({"sub": USER_ID, "aud": "authenticated", "exp": int(time.time()) + 300}, secret, "HS256")
        assert whoami(TestClient(app), token).status_code == 200
    finally:
        app.dependency_overrides.clear()
