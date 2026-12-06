"""Database tables as Python classes (SQLAlchemy ORM).

These describe tables created by the SQL files in migrations/. They don't
create tables themselves; run the SQL in Supabase for that.
"""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Boolean, DateTime, Numeric, SmallInteger, Text, func
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Profile(Base):
    """One row per user: what onboarding and the settings screen save."""

    __tablename__ = "profiles"
    __table_args__ = {"schema": "app"}

    user_id: Mapped[UUID] = mapped_column(primary_key=True)
    full_name: Mapped[str | None] = mapped_column(Text)
    skills: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    target_roles: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    exp_years: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    current_ctc_lpa: Mapped[Decimal | None] = mapped_column(Numeric(7, 2))
    expected_ctc_lpa: Mapped[Decimal | None] = mapped_column(Numeric(7, 2))
    notice_days: Mapped[int | None] = mapped_column(SmallInteger)
    cities: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    work_modes: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    digest_opt_in: Mapped[bool] = mapped_column(Boolean, default=False)
    onboarded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
