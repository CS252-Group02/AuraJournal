from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, Float, ForeignKey, SmallInteger, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, CreatedAt


if TYPE_CHECKING:
    from app.models.journal_entry import JournalEntry


MOOD_SOURCES = ("ai", "local", "manual")


class MoodRecord(CreatedAt, Base):
    __tablename__ = "mood_records"
    __table_args__ = (
        CheckConstraint(
            "mood_level IS NULL OR (mood_level >= 1 AND mood_level <= 5)",
            name="ck_mood_records_level",
        ),
        CheckConstraint(
            "source IS NULL OR source IN ('ai', 'local', 'manual')",
            name="ck_mood_records_source",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    entry_id: Mapped[UUID] = mapped_column(
        ForeignKey("journal_entries.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    valence: Mapped[float] = mapped_column(Float, nullable=False)
    arousal: Mapped[float] = mapped_column(Float, nullable=False)
    mood_level: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    source: Mapped[str | None] = mapped_column(Text, nullable=True)
    entry: Mapped[JournalEntry] = relationship(back_populates="mood_record")
