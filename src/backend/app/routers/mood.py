from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.ai_errors import ai_service_error
from app.auth import current_user
from app.database import get_session
from app.limits import ai_budget
from app.models import JournalEntry, MoodRecord, User
from app.schemas.entries import JournalDate
from app.schemas.mood import (
    EntryMoodResponse,
    EntryMoodUpsertRequest,
    MoodAnalyzeRequest,
    MoodAnalyzeResponse,
    TodayMoodResponse,
)
from app.services import (
    AIInvalidResponseError,
    AIServiceNotConfiguredError,
    AIServiceUnavailableError,
    EmptyJournalError,
)
from app.services.ai_mood import JournalMoodAnalyzer, valence_arousal_for_level

BANGKOK_TZ = ZoneInfo("Asia/Bangkok")

router = APIRouter(tags=["mood"])


def get_journal_mood_analyzer(request: Request) -> JournalMoodAnalyzer:
    return request.app.state.journal_mood_analyzer


def _resolve_mood_level(record: MoodRecord | None) -> int | None:
    if record is None:
        return None
    if record.mood_level is not None:
        return record.mood_level
    return None


@router.post("/api/ai/analyze-mood", response_model=MoodAnalyzeResponse, dependencies=[Depends(ai_budget)])
def analyze_mood(
    payload: MoodAnalyzeRequest,
    analyzer: JournalMoodAnalyzer = Depends(get_journal_mood_analyzer),
) -> MoodAnalyzeResponse:
    try:
        if analyzer is None:
            raise AIServiceNotConfiguredError
        return MoodAnalyzeResponse.model_validate(analyzer.analyze(payload.content))
    except EmptyJournalError:
        raise HTTPException(422, "Journal content cannot be empty.") from None
    except (AIInvalidResponseError, ValidationError, AIServiceNotConfiguredError, AIServiceUnavailableError) as error:
        raise ai_service_error(
            error,
            invalid_detail="AI service returned an invalid mood analysis.",
            unavailable_detail="AI mood service is unavailable. Please try again later.",
        ) from None


@router.get("/api/mood/today", response_model=TodayMoodResponse)
def get_today_mood(
    date: JournalDate | None = None,
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
) -> TodayMoodResponse:
    target_date = date or datetime.now(BANGKOK_TZ).date()
    entry = session.scalar(
        select(JournalEntry)
        .options(selectinload(JournalEntry.mood_record))
        .where(
            JournalEntry.user_id == user.id,
            JournalEntry.journal_date == target_date,
        )
        .order_by(JournalEntry.created_at.desc(), JournalEntry.id.desc())
        .limit(1)
    )
    if entry is None:
        return TodayMoodResponse(journal_date=target_date, entry_id=None, mood_level=None, source=None)
    record = entry.mood_record
    return TodayMoodResponse(
        journal_date=target_date,
        entry_id=entry.id,
        mood_level=_resolve_mood_level(record),
        source=record.source if record is not None else None,
    )


@router.get("/api/entries/{entry_id}/mood", response_model=EntryMoodResponse)
def get_entry_mood(
    entry_id: UUID,
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
) -> EntryMoodResponse:
    entry = session.scalar(
        select(JournalEntry)
        .options(selectinload(JournalEntry.mood_record))
        .where(JournalEntry.id == entry_id, JournalEntry.user_id == user.id)
    )
    if entry is None:
        raise HTTPException(404, "Journal entry was not found.")
    record = entry.mood_record
    return EntryMoodResponse(
        entry_id=entry.id,
        journal_date=entry.journal_date,
        mood_level=_resolve_mood_level(record),
        valence=record.valence if record is not None else None,
        arousal=record.arousal if record is not None else None,
        source=record.source if record is not None else None,
    )


@router.post("/api/entries/{entry_id}/mood", response_model=EntryMoodResponse)
def upsert_entry_mood(
    entry_id: UUID,
    payload: EntryMoodUpsertRequest,
    request: Request,
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
) -> EntryMoodResponse:
    snapshot = session.scalar(
        select(JournalEntry).where(JournalEntry.id == entry_id, JournalEntry.user_id == user.id)
    )
    if snapshot is None:
        raise HTTPException(404, "Journal entry was not found.")
    expected_version = snapshot.content_version
    content = snapshot.content

    # Release the read transaction before calling an external AI provider.
    session.rollback()

    if not payload.analyze and payload.mood_level is not None:
        mood_level = payload.mood_level
        valence, arousal = valence_arousal_for_level(mood_level)
        source = payload.source or "manual"
    else:
        analyzer = request.app.state.journal_mood_analyzer
        try:
            if analyzer is None:
                raise AIServiceNotConfiguredError
            analyzed = MoodAnalyzeResponse.model_validate(analyzer.analyze(content))
            mood_level = analyzed.mood_level
            valence = analyzed.valence
            arousal = analyzed.arousal
            source = "ai"
        except (AIInvalidResponseError, ValidationError, AIServiceNotConfiguredError, AIServiceUnavailableError, EmptyJournalError) as error:
            if payload.fallback_mood_level is not None:
                mood_level = payload.fallback_mood_level
                valence, arousal = valence_arousal_for_level(mood_level)
                source = "local"
            elif isinstance(error, EmptyJournalError):
                raise HTTPException(422, "Journal content cannot be empty.") from None
            else:
                raise ai_service_error(
                    error,
                    invalid_detail="AI service returned an invalid mood analysis.",
                    unavailable_detail="AI mood service is unavailable. Please try again later.",
                ) from None

    locked = session.scalar(
        select(JournalEntry)
        .options(selectinload(JournalEntry.mood_record))
        .where(JournalEntry.id == entry_id, JournalEntry.user_id == user.id)
        .with_for_update()
    )
    if locked is None:
        raise HTTPException(404, "Journal entry was not found.")
    if locked.content_version != expected_version:
        raise HTTPException(409, "Journal entry changed while analyzing mood. Please try again.")

    if locked.mood_record is None:
        record = MoodRecord(
            entry_id=locked.id,
            mood_level=mood_level,
            valence=valence,
            arousal=arousal,
            source=source,
        )
        session.add(record)
    else:
        record = locked.mood_record
        record.mood_level = mood_level
        record.valence = valence
        record.arousal = arousal
        record.source = source

    session.commit()
    session.refresh(record)
    return EntryMoodResponse(
        entry_id=locked.id,
        journal_date=locked.journal_date,
        mood_level=record.mood_level,
        valence=record.valence,
        arousal=record.arousal,
        source=record.source,
    )
