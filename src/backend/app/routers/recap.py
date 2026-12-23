from uuid import UUID

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.orm import Session

from app.auth import current_user, revalidate_session_owner
from app.database import get_session
from app.limits import consume_ai_budget
from app.models import AnnualRecapPersona, JournalEntry, User
from app.schemas.recap import AnnualRecapPersonaRequest, AnnualRecapResponse, GeneratedWriterPersona, StreakEvent
from app.services.recap_annual import build_annual_recap, category_distribution, compute_streak_event
from app.services.recap_persona import writer_persona_cache_signature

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


@router.post("/annual/persona")
def annual_persona(payload: AnnualRecapPersonaRequest, request: Request, session: Session = Depends(get_session), user: User = Depends(current_user)):
    if not payload.ai_consent:
        raise HTTPException(409, "AI consent is required to personalize your writer portrait.")
    entries = list(session.scalars(select(JournalEntry).where(JournalEntry.user_id == user.id, JournalEntry.journal_date >= date(payload.year, 1, 1), JournalEntry.journal_date <= date(payload.year, 12, 31))))
    categories, percentages, signature, dominant, title, description = category_distribution(entries)
    cache_signature = writer_persona_cache_signature(signature)
    fallback = dict(title=title, description=description, dominantCategory=dominant, source="fallback", cached=False)
    if not entries:
        return fallback
    existing = session.scalar(select(AnnualRecapPersona).where(AnnualRecapPersona.user_id == user.id, AnnualRecapPersona.year == payload.year))
    if existing and existing.source == "groq" and existing.distribution_signature == cache_signature and not payload.force_refresh:
        return dict(title=existing.title, description=existing.description, dominantCategory=dominant, source="groq", cached=True)
    generator = getattr(request.app.state, "recap_persona_generator", None)
    if generator is None:
        return fallback
    lock_key = f"recap-persona:{user.id}:{payload.year}"
    lock_conn = request.app.state.engine.connect().execution_options(isolation_level="AUTOCOMMIT")
    owner_id = user.id
    try:
        locked = lock_conn.execute(text("SELECT pg_try_advisory_lock(hashtextextended(:key, 0))"), {"key": lock_key}).scalar()
        if not locked:
            raise HTTPException(429, "Persona generation is already running.", headers={"Retry-After": "5"})
        consume_ai_budget(request, user, session)
        session.rollback()
        try:
            result = GeneratedWriterPersona.model_validate(generator.generate(payload.year, percentages))
        except Exception:
            return fallback
        revalidate_session_owner(request, session, owner_id)
        stmt = insert(AnnualRecapPersona).values(user_id=owner_id, year=payload.year, distribution_signature=cache_signature, title=result.title, description=result.description, source="groq").on_conflict_do_update(index_elements=[AnnualRecapPersona.user_id, AnnualRecapPersona.year], set_={"distribution_signature": cache_signature, "title": result.title, "description": result.description, "source": "groq", "updated_at": func.now()})
        session.execute(stmt)
        session.commit()
        return dict(title=result.title, description=result.description, dominantCategory=dominant, source="groq", cached=False)
    finally:
        try:
            lock_conn.execute(text("SELECT pg_advisory_unlock(hashtextextended(:key, 0))"), {"key": lock_key})
        finally:
            lock_conn.close()
