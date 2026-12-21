from uuid import UUID

from pydantic import BaseModel, Field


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
