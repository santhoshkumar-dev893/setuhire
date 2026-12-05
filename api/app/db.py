"""Database connection (SQLAlchemy 2 + psycopg 3).

Endpoints get a session with `db: DB` in their arguments. The session is
closed after each request.
"""

from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings


@lru_cache
def get_engine() -> Engine:
    url = get_settings().database_url
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    # pool_pre_ping drops dead connections, which matters on free tiers
    # where the service sleeps between requests.
    return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5)


def get_db() -> Iterator[Session]:
    session = sessionmaker(bind=get_engine(), expire_on_commit=False)()
    try:
        yield session
    finally:
        session.close()


DB = Annotated[Session, Depends(get_db)]
