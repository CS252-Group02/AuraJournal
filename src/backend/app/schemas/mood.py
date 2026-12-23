from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.ai import JournalTitleRequest


class MoodAnalyzeRequest(JournalTitleRequest):
    """Validate journal text using the shared 1..5000 char nonblank contract."""


class MoodAnalyzeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", revalidate_instances="always")

    mood_level: int = Field(ge=1, le=5, strict=True)
    valence: float = Field(ge=-1.0, le=1.0)
    arousal: float = Field(ge=0.0, le=1.0)


class EntryMoodUpsertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analyze: bool = Field(default=True, strict=True)
    fallback_mood_level: int | None = Field(default=None, ge=1, le=5, strict=True)
    mood_level: int | None = Field(default=None, ge=1, le=5, strict=True)
    source: Literal["ai", "local", "manual"] | None = None

    @model_validator(mode="after")
    def validate_manual_payload(self):
        if not self.analyze and self.mood_level is None:
            raise ValueError("Provide mood_level when analyze is false.")
        return self


class EntryMoodResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    entry_id: UUID
    journal_date: date
    mood_level: int | None
    valence: float | None
    arousal: float | None
    source: str | None


class TodayMoodResponse(BaseModel):
    journal_date: date
    entry_id: UUID | None
    mood_level: int | None
    source: str | None
