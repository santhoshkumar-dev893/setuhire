"""Sign-in tests with tokens we sign ourselves, so no Supabase is needed."""

import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app import auth
from app.config import Settings, get_settings
from app.main import app

USER_ID = "8f1c2b9e-1111-4a2b-9c3d-000000000001"
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())


class FakeJwksClient:
    def get_signing_key_from_jwt(self, token):
        return PRIVATE_KEY.public_key()


def make_token(**overrides):
    claims = {"sub": USER_ID, "email": "a@example.com", "aud": "authenticated", "exp": int(time.time()) + 300}
    claims.update(overrides)
    return jwt.encode(claims, PRIVATE_KEY, algorithm="ES256")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(auth, "_jwks_client", lambda url: FakeJwksClient())
    app.dependency_overrides[get_settings] = lambda: Settings(supabase_url="https://example.supabase.co")
    yield TestClient(app)
    app.dependency_overrides.clear()


def whoami(client, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.get("/me/whoami", headers=headers)


def test_valid_token(client):
    res = whoami(client, make_token())
    assert res.status_code == 200
    assert res.json() == {"id": USER_ID, "email": "a@example.com"}


def test_missing_token(client):
    assert whoami(client).status_code == 401


def test_expired_token(client):
    assert whoami(client, make_token(exp=int(time.time()) - 10)).status_code == 401


def test_wrong_audience(client):
    assert whoami(client, make_token(aud="anon")).status_code == 401


def test_token_signed_by_someone_else(client):
    other_key = ec.generate_private_key(ec.SECP256R1())
    forged = jwt.encode({"sub": USER_ID, "aud": "authenticated", "exp": int(time.time()) + 300}, other_key, "ES256")
    assert whoami(client, forged).status_code == 401


def test_legacy_hs256_secret(monkeypatch):
    secret = "x" * 40
    app.dependency_overrides[get_settings] = lambda: Settings(supabase_jwt_secret=secret)
    try:
        token = jwt.encode({"sub": USER_ID, "aud": "authenticated", "exp": int(time.time()) + 300}, secret, "HS256")
        assert whoami(TestClient(app), token).status_code == 200
    finally:
        app.dependency_overrides.clear()
