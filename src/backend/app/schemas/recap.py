from uuid import UUID

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


class StreakEvent(BaseModel):
    previous_streak: int
    current_streak: int
    extended_today: bool
    week_days: list[bool] = Field(min_length=7, max_length=7)
    today_index: int = Field(ge=0, le=6)


class AnnualRecapIllustration(BaseModel):
    id: UUID
    src: str
    caption: str
    date: str


class AnnualRecapResponse(BaseModel):
    year: int
    totalPages: int
    activeDays: int
    totalWords: int
    longestStreak: int
    longestStreakRange: str
    monthlyCounts: list[int] = Field(min_length=12, max_length=12)
    peakHourLabel: str
    peakWindowLabel: str
    illustrations: list[AnnualRecapIllustration]
    archetypeTitle: str
    archetypeLine: str
    dayRhythm: list["AnnualRecapDayRhythm"]
    categories: list["AnnualRecapCategory"]
    writerPersona: "AnnualRecapWriterPersona"


class AnnualRecapDayRhythm(BaseModel):
    label: str
    percent: int
    isPrimary: bool


class AnnualRecapCategory(BaseModel):
    id: str
    name: str
    percent: int
    count: int
    color: str


class AnnualRecapWriterPersona(BaseModel):
    title: str
    description: str
    dominantCategory: str | None
    source: Literal["groq", "fallback"]
    cached: bool


class AnnualRecapPersonaRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    year: int = Field(ge=1970, le=2100)
    ai_consent: bool = Field(strict=True)
    force_refresh: bool = False


class GeneratedWriterPersona(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=120, max_length=480)

    @field_validator("title", "description")
    @classmethod
    def plain_text(cls, value):
        if any(ord(char) < 32 or char in "*`_#" for char in value) or value != value.strip():
            raise ValueError("Text must be plain, single-line text.")
        if value[0] in "\"'“”‘’" or value[-1] in "\"'“”‘’":
            raise ValueError("Enclosing quotes are not allowed.")
        return value
