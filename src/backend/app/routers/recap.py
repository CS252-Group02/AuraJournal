from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.database import get_session
from app.models import JournalEntry, User
from app.schemas.recap import AnnualRecapResponse, StreakEvent
from app.services.recap_annual import build_annual_recap, compute_streak_event

router = APIRouter(prefix="/api/recap", tags=["recap"])


@router.get("/streak-event", response_model=StreakEvent)
def entry_streak_event(
    entry_id: UUID = Query(...),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    entry = session.scalar(
        select(JournalEntry).where(
            JournalEntry.id == entry_id,
            JournalEntry.user_id == user.id,
        )
    )
    if entry is None:
        raise HTTPException(status_code=404, detail="Journal entry was not found.")
    earlier_count = session.scalar(
        select(func.count())
        .select_from(JournalEntry)
        .where(
            JournalEntry.user_id == user.id,
            JournalEntry.journal_date == entry.journal_date,
            JournalEntry.id != entry.id,
            or_(
                JournalEntry.created_at < entry.created_at,
                and_(
                    JournalEntry.created_at == entry.created_at,
                    JournalEntry.id < entry.id,
                ),
            ),
        )
    )
    return compute_streak_event(
        session,
        user.id,
        entry.journal_date,
        had_entry_on_date_before=(earlier_count or 0) > 0,
    )


@router.get("/annual", response_model=AnnualRecapResponse)
def annual_recap(
    request: Request,
    year: int = Query(ge=1970, le=2100),
    tz_offset_minutes: int = Query(default=0, ge=-840, le=840),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    return build_annual_recap(
        session,
        user.id,
        year,
        request.app.state.image_storage,
        tz_offset_minutes=tz_offset_minutes,
    )
