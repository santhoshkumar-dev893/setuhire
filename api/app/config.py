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

    # Match score weights (Skills & Domain, CTC & Notice, Location & Experience).
    # They don't need to add up to 100; the total is scaled to 0-100.
    score_weight_skills: float = 50
    score_weight_ctc_notice: float = 25
    score_weight_location_exp: float = 25
    # Jobs scoring below this are left out of the Matched Jobs list.
    min_match_score: int = 50
    # Match labels on job cards: "great" from this score, "good" from the next,
    # "stretch" below that (down to min_match_score).
    label_great_min: int = 80
    label_good_min: int = 65
    # The scraper runs every morning. Older than this, the web shows a "running late" banner.
    stale_after_hours: int = 36
    # The API keeps the active jobs in memory for this many seconds (0 = always
    # read the database). Jobs change once a day, and reading all of them from a
    # far-away database on every page load is the slowest part of Matched Jobs.
    job_cache_seconds: int = 300

    # Shared secret for /internal/* endpoints called by cron jobs.
    internal_secret: str = ""

    @property
    def score_weights(self) -> tuple[float, float, float]:
        return (self.score_weight_skills, self.score_weight_ctc_notice, self.score_weight_location_exp)

    def match_label(self, score: int) -> str:
        if score >= self.label_great_min:
            return "great"
        if score >= self.label_good_min:
            return "good"
        return "stretch"

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()
