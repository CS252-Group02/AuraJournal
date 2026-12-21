from datetime import date, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator

Locale = Literal['en', 'vi']
SupportKind = Literal['urgent_support', 'professional_support']
BoundaryOutcome = Literal[SupportKind, 'mood_boundary', 'out_of_scope']
Outcome = Literal[BoundaryOutcome, 'reflection']


class ReflectionTurnRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    turn_id: UUID
    expected_revision: int = Field(ge=0, le=2_147_483_646, strict=True)
    message: str = Field(min_length=1, max_length=2000)
    locale: Locale
    timezone: str = Field(default='UTC', min_length=1, max_length=100)

    @field_validator('timezone')
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ValueError, ZoneInfoNotFoundError):
            raise ValueError('Choose a valid IANA timezone.') from None
        return value

    @field_validator('message')
    @classmethod
    def plain_text(cls, value: str) -> str:
        if any(ord(char) < 32 and char not in '\n\r\t' for char in value):
            raise ValueError('Message contains unsupported control characters.')
        return value


def valid_context(value):
    if value is None:
        return value
    try:
        kind, key = value.split(':', 1)
        if kind == 'entry':
            return 'entry:' + str(UUID(key))
        day = date.fromisoformat(key)
        if kind not in {'day', 'week'} or key != day.isoformat() or (kind == 'week' and day.weekday() != 0):
            raise ValueError
        if kind == 'week':
            from datetime import timedelta
            day + timedelta(days=6)
        return value
    except (ValueError, OverflowError):
        raise ValueError('Choose an entry, date or Monday-based week.') from None


class ReflectionChatCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    context: str | None = Field(default=None, max_length=64)
    validate_context = field_validator('context')(valid_context)
    journal_access_acknowledged: bool = Field(default=False, strict=True)


class ReflectionChatMetadata(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    title: str
    context: str | None = None
    revision: int
    use_journals: bool
    journal_access_version: int
    created_at: datetime
    updated_at: datetime


class ReflectionChatAccess(BaseModel):
    model_config = ConfigDict(extra='forbid')
    use_journals: bool = Field(strict=True)
    expected_journal_access_version: int = Field(ge=0, le=2_147_483_646, strict=True)


class ReflectionSource(BaseModel):
    entry_id: UUID
    journal_date: date


class ReflectionTurn(BaseModel):
    turn_id: UUID
    revision: int
    message: str
    reply: str
    outcome: Outcome
    support_kind: SupportKind | None
    sources: list[ReflectionSource]
    created_at: datetime


class ReflectionChatList(BaseModel):
    chats: list[ReflectionChatMetadata]
    next_cursor: str | None


class ReflectionChatDetail(BaseModel):
    chat: ReflectionChatMetadata
    turns: list[ReflectionTurn]
    next_before_revision: int | None


class SupportLink(BaseModel):
    label: str
    url: str


class SupportOption(BaseModel):
    guidance: str
    resources: list[SupportLink]


class ReflectionSupport(BaseModel):
    country: str
    locale: Locale
    urgent_support: SupportOption
    professional_support: SupportOption
