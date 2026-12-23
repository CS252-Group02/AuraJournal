from __future__ import annotations

from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, CreatedAt, UpdatedAt


class MemoirChapterTitles(CreatedAt, UpdatedAt, Base):
    __tablename__ = "memoir_chapter_titles"
    __table_args__ = (
        UniqueConstraint("user_id", "year", name="uq_memoir_chapter_titles_user_year"),
        CheckConstraint("year BETWEEN 1970 AND 2100", name="ck_memoir_chapter_titles_year"),
        CheckConstraint("jsonb_typeof(titles_json) = 'object'", name="ck_memoir_chapter_titles_object"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    chapters_signature: Mapped[str] = mapped_column(String(64), nullable=False)
    titles_json: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
