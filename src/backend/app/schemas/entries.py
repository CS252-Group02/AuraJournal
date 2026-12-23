from datetime import date, datetime
import re
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator

from app.models.journal_entry import PRIMARY_CATEGORIES


def _calendar_date(value):
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Use a non-null journal date in YYYY-MM-DD form.")
    return date.fromisoformat(value)


JournalDate = Annotated[date, BeforeValidator(_calendar_date)]


def _primary_category(value):
    if value not in PRIMARY_CATEGORIES:
        raise ValueError(f"Choose a journal category from: {', '.join(PRIMARY_CATEGORIES)}.")
    return value


def _category_filter(value):
    if value != "uncategorized" and value not in PRIMARY_CATEGORIES:
        raise ValueError(f"Choose a journal category from: {', '.join(PRIMARY_CATEGORIES)}, uncategorized.")
    return value


PrimaryCategory = Annotated[str, BeforeValidator(_primary_category)]
CategoryFilter = Annotated[str, BeforeValidator(_category_filter)]


class _EntryWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    journal_date: date | None = None
    title: str | None = Field(default=None, max_length=100)
    category: PrimaryCategory | None = None

    @field_validator("title", mode="before")
    @classmethod
    def normalize_title(cls, value):
        if not isinstance(value, str):
            return value
        title = value.strip()
        if any(ord(character) < 32 or 127 <= ord(character) <= 159 for character in title) or len(title.splitlines()) > 1:
            raise ValueError("Use a single-line title without control characters.")
        return title or None

    @field_validator("journal_date", mode="before")
    @classmethod
    def calendar_date(cls, value):
        # An omitted field uses the database default/preserves the old value.
        # Explicit nulls, timestamps and numeric Unix times are not calendar dates.
        return _calendar_date(value)


class EntryCreate(_EntryWrite):
    content: str = Field(min_length=1, max_length=5000)


class EntryUpdate(_EntryWrite):
    content: str | None = Field(default=None, min_length=1, max_length=5000)

    @field_validator("content", mode="before")
    @classmethod
    def non_null_content(cls, value):
        if value is None:
            raise ValueError("Content cannot be null.")
        return value

    @model_validator(mode="after")
    def at_least_one_field(self):
        if not self.model_fields_set:
            raise ValueError("Provide content, journal_date, title or category to update.")
        return self


class PhotoMetadata(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    revision: UUID


class EntryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    content: str
    journal_date: date
    title: str | None
    category: str | None
    photos: list[PhotoMetadata] = Field(default_factory=list)
    ai_summary: str | None
    ai_summarized_at: datetime | None
    created_at: datetime
    updated_at: datetime
