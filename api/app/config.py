"""App settings, read from environment variables (or a local .env file).

pydantic-settings matches each field to an env var with the same name in
capitals, e.g. `supabase_url` <- SUPABASE_URL.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Postgres connection string from Supabase (Connect > Session pooler).
    # Example: postgresql+psycopg://postgres.abc:PASSWORD@aws-0-ap-south-1.pooler.supabase.com:5432/postgres
    database_url: str = ""

    # https://<project>.supabase.co. Used to fetch the public keys that
    # sign users' login tokens.
    supabase_url: str = ""
    # Only for older Supabase projects that still sign tokens with a shared
    # secret (HS256). Leave empty to use the public keys (recommended).
    supabase_jwt_secret: str = ""

    # Web origins allowed to call the API from a browser.
    cors_origins: list[str] = ["http://localhost:3000"]

    # Requests allowed per visitor (IP address), e.g. "120/minute".
    # Individual endpoints can set tighter limits with @limiter.limit(...).
    rate_limit_default: str = "120/minute"
    rate_limit_enabled: bool = True
    rate_limit_storage_uri: str = "memory://"

    # Shared secret for /internal/* endpoints called by cron jobs.
    internal_secret: str = ""

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()
