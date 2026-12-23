from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


DensityTier = Literal["quiet", "normal", "packed"]


class RecapMonthStat(BaseModel):
    shortLabel: str
    month: str
    entries: int
    isPeak: bool = False


class RecapDayRhythm(BaseModel):
    label: str
    percent: int
    isPrimary: bool = False


class RecapCategory(BaseModel):
    id: str
    name: str
    percent: int
    color: str
    entryCount: int


class RecapPersona(BaseModel):
    archetype: str
    comment: str
    signatureTrait: str


class RecapSeal(BaseModel):
    title: str
    subtitle: str
    badgeEmoji: str | None = None


class RecapData(BaseModel):
    year: int
    subtitle: str
    pagesWritten: int
    daysShownUp: int
    totalWords: int
    yearCoveragePercent: int
    avgWordsPerPage: int
    activeMonthsCount: int
    longestStreakDays: int
    longestStreakRange: str
    streakDayLabels: list[str]
    monthlyStats: list[RecapMonthStat]
    peakMonthSummary: str
    favoriteHour: str
    favoriteHourSubtitle: str
    dayRhythm: list[RecapDayRhythm]
    categories: list[RecapCategory]
    persona: RecapPersona
    seal: RecapSeal
    chapterCount: int
    recommendedTitles: list[str]


class SideStory(BaseModel):
    id: str
    date: str
    title: str
    excerpt: str
    fullText: list[str]
    mood: str
    sceneType: str
    imageUrl: str | None = None
    keepsakeScore: float
    hasVoice: bool = False
    dx: int
    dy: int
    clustered: bool = False


class ChapterArc(BaseModel):
    id: str
    index: int
    dateRange: str
    title: str
    caption: str
    sceneType: str
    imageUrl: str | None = None
    pathT: float
    x: float
    y: float
    cardX: float
    cardY: float
    tiltDeg: float
    density: DensityTier
    totalEntries: int
    heroStory: SideStory
    sideStories: list[SideStory]


class MemoirChapter(BaseModel):
    id: str
    roman: str
    title: str
    dateRange: str
    entryCount: int
    theme: Literal["frost", "spring", "summer", "amber", "twilight"]
    palette: tuple[str, str, str]
    tags: list[str]
    pathD: str
    arcs: list[ChapterArc]


class MemoirResponse(BaseModel):
    recap: RecapData
    chapters: list[MemoirChapter]
    savedTitle: str | None = None
    chapterTitlesSource: Literal["groq", "fallback"] = "fallback"


class SaveMemoirTitleRequest(BaseModel):
    title: str = Field(min_length=1, max_length=46)

    @field_validator("title", mode="before")
    @classmethod
    def trim_title(cls, value):
        return value.strip() if isinstance(value, str) else value


class SaveMemoirTitleResponse(BaseModel):
    title: str


class GenerateChapterTitlesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    force_refresh: bool = False


class GenerateChapterTitlesResponse(BaseModel):
    titles: dict[str, str]
    source: Literal["groq", "fallback"]
    cached: bool
