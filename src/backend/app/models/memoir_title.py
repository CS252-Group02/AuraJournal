from __future__ import annotations

from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, CreatedAt, UpdatedAt


class MemoirTitle(CreatedAt, UpdatedAt, Base):
    __tablename__ = "memoir_titles"
    __table_args__ = (
        UniqueConstraint("user_id", "year", name="uq_memoir_titles_user_year"),
        CheckConstraint("year BETWEEN 1970 AND 2100", name="ck_memoir_titles_year"),
        CheckConstraint("char_length(title) BETWEEN 1 AND 46", name="ck_memoir_titles_title_length"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(46), nullable=False)
