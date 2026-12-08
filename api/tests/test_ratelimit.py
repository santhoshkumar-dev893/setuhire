"""Rate limit tests. Each test gets a fresh app with a tiny limit."""

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from slowapi import Limiter
from slowapi.util import get_remote_address

from app import ratelimit


def make_client(monkeypatch, limit="3/minute"):
    test_limiter = Limiter(key_func=get_remote_address, default_limits=[limit], headers_enabled=True)
    monkeypatch.setattr(ratelimit, "limiter", test_limiter)
    app = FastAPI()
    ratelimit.setup_rate_limiting(app)

    @app.get("/ping")
    def ping(request: Request):
        return {"ok": True}

    @app.get("/health")
    @test_limiter.exempt
    def health():
        return {"status": "ok"}

    return TestClient(app)


def test_blocks_after_limit(monkeypatch):
    client = make_client(monkeypatch)
    for _ in range(3):
        assert client.get("/ping").status_code == 200
    res = client.get("/ping")
    assert res.status_code == 429
    assert "Too many requests" in res.json()["detail"]
    assert "Retry-After" in res.headers


def test_health_is_never_limited(monkeypatch):
    client = make_client(monkeypatch, limit="1/minute")
    for _ in range(5):
        assert client.get("/health").status_code == 200


def test_real_app_has_rate_limiting():
    from app.main import app

    assert app.state.limiter is ratelimit.limiter
