from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_session
from app.auth import current_user
from app.models import JournalEntry, User
from app.schemas.entries import CategoryFilter, EntryCreate, EntryCreateResponse, EntryResponse, EntryUpdate, JournalDate
from app.services.journal_export import export_journal
from app.services.journal_history import category_counts, entries_in_range, search_entries
from app.services.journal_images import has_owned_image_reference
from app.services.pixel_jobs import invalidate_pixel_jobs, schedule_pixel_art
from app.services.recap_annual import compute_streak_event

router = APIRouter(prefix="/api/entries", tags=["entries"])


@router.post("", response_model=EntryCreateResponse, status_code=201)
def create_entry(payload: EntryCreate, request: Request, session: Session = Depends(get_session), user: User = Depends(current_user)):
    content = payload.content.strip()
    if not content:
        raise HTTPException(status_code=422, detail="Entry content cannot be blank.")
    metadata = payload.model_dump(exclude={"content"}, exclude_unset=True)
    entry = JournalEntry(content=content, user_id=user.id, **metadata)
    session.add(entry)
    session.flush()
    existing_count = session.scalar(
        select(func.count())
        .select_from(JournalEntry)
        .where(
            JournalEntry.user_id == user.id,
            JournalEntry.journal_date == entry.journal_date,
            JournalEntry.id != entry.id,
        )
    )
    had_before = (existing_count or 0) > 0
    streak_event = compute_streak_event(
        session,
        user.id,
        entry.journal_date,
        had_entry_on_date_before=had_before,
    )
    schedule_pixel_art(session, entry, enabled=request.app.state.pixel_art_enabled)
    session.commit()
    session.refresh(entry)
    return EntryCreateResponse.model_validate(entry).model_copy(update={"streak_event": streak_event})


@router.get("", response_model=list[EntryResponse])
def list_entries(q: str | None = Query(default=None, max_length=5000),
                 start: JournalDate | None = None, end: JournalDate | None = None,
                 category: CategoryFilter | None = None,
                 sort: Literal["newest", "oldest"] | None = None,
                 limit: int | None = Query(default=None, ge=1),
                 offset: int = Query(default=0, ge=0),
                 session: Session = Depends(get_session), user: User = Depends(current_user)):
    if sort is None and q is None and start is None and end is None and category is None:
        query = (
            select(JournalEntry)
            .where(JournalEntry.user_id == user.id)
            .order_by(JournalEntry.created_at.desc(), JournalEntry.id.desc())
        )
        query = query.offset(offset)
        if limit is not None:
            query = query.limit(limit)
        return list(session.scalars(query))
    try:
        return search_entries(session, user.id, q or "", start, end, sort or "newest", limit, offset,
                              category=category)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.get("/by-date", response_model=list[EntryResponse])
def entries_by_date(date: JournalDate, category: CategoryFilter | None = None,
                    session: Session = Depends(get_session), user: User = Depends(current_user)):
    if category is not None:
        return search_entries(session, user.id, start=date, end=date, category=category)
    return entries_in_range(session, user.id, date, date)


@router.get("/category-counts", response_model=dict[str, int])
def entry_category_counts(q: str | None = Query(default=None, max_length=5000),
                          start: JournalDate | None = None, end: JournalDate | None = None,
                          session: Session = Depends(get_session), user: User = Depends(current_user)):
    try:
        return category_counts(session, user.id, q or "", start, end)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.get("/export", responses={200: {"description": "JSON journal attachment"}})
def export_entries(session: Session = Depends(get_session), user: User = Depends(current_user)):
    return export_journal(session, user.id)


def owned_entry(entry_id: UUID, session: Session, user: User) -> JournalEntry:
    entry = session.scalar(select(JournalEntry).where(
        JournalEntry.id == entry_id, JournalEntry.user_id == user.id,
    ).with_for_update())
    if entry is None:
        raise HTTPException(404, "Journal entry was not found.")
    return entry


@router.get("/{entry_id}", response_model=EntryResponse)
def get_entry(entry_id: UUID, session: Session = Depends(get_session), user: User = Depends(current_user)):
    return owned_entry(entry_id, session, user)


@router.patch("/{entry_id}", response_model=EntryResponse)
def update_entry(entry_id: UUID, payload: EntryUpdate, request: Request,
                 session: Session = Depends(get_session), user: User = Depends(current_user)):
    entry = owned_entry(entry_id, session, user)
    old_image_key = None
    updates = payload.model_dump(exclude_unset=True)
    if "content" in updates:
        content = updates["content"].strip()
        if not content:
            raise HTTPException(422, "Entry content cannot be blank.")
        if entry.content != content:
            entry.content = content
            entry.content_version += 1
            # Saved AI output describes the previous content and must be regenerated.
            entry.ai_summary = None
            entry.ai_reflection_question = None
            entry.ai_summarized_at = None
            preserve_image = entry.image is not None and getattr(
                request.app.state, "preserve_existing_images_on_edit", False
            )
            if not preserve_image:
                invalidate_pixel_jobs(session, entry.id)
                if entry.image is not None:
                    if has_owned_image_reference(entry.image):
                        old_image_key = entry.image.image_url
                    session.delete(entry.image)
                schedule_pixel_art(session, entry, enabled=request.app.state.pixel_art_enabled)
    for field in ("journal_date", "title", "category"):
        if field in updates:
            setattr(entry, field, updates[field])
    session.commit()
    session.refresh(entry)
    if old_image_key is not None:
        request.app.state.image_storage.delete(old_image_key)
    return entry


@router.delete("/{entry_id}", status_code=204)
def delete_entry(entry_id: UUID, request: Request, session: Session = Depends(get_session), user: User = Depends(current_user)):
    entry = owned_entry(entry_id, session, user)
    old_image_key = (entry.image.image_url if entry.image is not None
                     and has_owned_image_reference(entry.image) else None)
    session.delete(entry)
    session.commit()
    if old_image_key is not None:
        request.app.state.image_storage.delete(old_image_key)
    return Response(status_code=204)
