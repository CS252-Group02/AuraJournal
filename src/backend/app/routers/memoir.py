import logging
from datetime import date

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query, Request, Response
from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import current_user, revalidate_session_owner
from app.database import get_session
from app.limits import consume_ai_budget
from app.models import JournalEntry, MemoirChapterTitles, MemoirTitle, User
from app.schemas.memoir import (
    GenerateChapterTitlesRequest,
    GenerateChapterTitlesResponse,
    MemoirResponse,
    SaveMemoirTitleRequest,
    SaveMemoirTitleResponse,
)
from app.services.memoir import (
    build_chapter_bundle,
    build_memoir,
    cached_chapter_titles,
    entries_for_year,
)
from app.services.memoir_chapter_titles import validate_chapter_titles_for_ids
from app.services._groq import JournalSummaryError
from app.services.memoir_book_titles import BookTitleSuggestions, local_book_titles, sample_moments


router = APIRouter(prefix="/api/memoir", tags=["memoir"])
logger = logging.getLogger(__name__)


@router.get("/{year}", response_model=MemoirResponse)
def memoir_for_year(
    request: Request,
    year: int = Path(ge=1970, le=2100),
    tz_offset_minutes: int = Query(default=0, ge=-840, le=840),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    return build_memoir(session, user.id, year, tz_offset_minutes, image_storage=request.app.state.image_storage)


@router.post("/{year}/title", response_model=SaveMemoirTitleResponse)
def save_memoir_title(
    payload: SaveMemoirTitleRequest,
    year: int = Path(ge=1970, le=2100),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    title = session.scalar(select(MemoirTitle).where(
        MemoirTitle.user_id == user.id,
        MemoirTitle.year == year,
    ))
    if title is None:
        title = MemoirTitle(user_id=user.id, year=year, title=payload.title)
        session.add(title)
    else:
        title.title = payload.title
    session.commit()
    return {"title": title.title}


def book_title_moments(session, owner, year):
    rows = session.execute(
        select(JournalEntry.journal_date, func.substr(JournalEntry.content, 1, 360))
        .where(JournalEntry.user_id == owner,
               JournalEntry.journal_date.between(date(year, 1, 1), date(year, 12, 31)))
        .order_by(JournalEntry.journal_date, JournalEntry.created_at, JournalEntry.id)
    ).all()
    return sample_moments(rows)


@router.post("/{year}/title-suggestions", response_model=BookTitleSuggestions)
def suggest_book_titles(request: Request, year: int = Path(ge=1970, le=2100),
                        session: Session = Depends(get_session), user: User = Depends(current_user)):
    owner = user.id
    moments = book_title_moments(session, owner, year)
    fallback = {"titles": local_book_titles(year, moments)}
    generator = getattr(request.app.state, "memoir_book_title_generator", None)
    if not moments or generator is None or not getattr(generator, "configured", True):
        return fallback

    consume_ai_budget(request, user, session)
    session.rollback()
    try:
        result = BookTitleSuggestions.model_validate(generator.generate(moments))
    except (JournalSummaryError, ValueError):
        result = None
    revalidate_session_owner(request, session, owner)
    latest = book_title_moments(session, owner, year)
    if latest != moments:
        return {"titles": local_book_titles(year, latest)}
    return result or fallback


@router.delete("/{year}/title", status_code=204)
def delete_memoir_title(
    year: int = Path(ge=1970, le=2100),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    title = session.scalar(select(MemoirTitle).where(
        MemoirTitle.user_id == user.id,
        MemoirTitle.year == year,
    ))
    if title is not None:
        session.delete(title)
        session.commit()
    return Response(status_code=204)


@router.post("/{year}/chapter-titles", response_model=GenerateChapterTitlesResponse)
def generate_memoir_chapter_titles(
    request: Request,
    payload: GenerateChapterTitlesRequest = Body(default_factory=GenerateChapterTitlesRequest),
    year: int = Path(ge=1970, le=2100),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    owner_id = user.id
    image_storage = request.app.state.image_storage
    entries = entries_for_year(session, owner_id, year)
    if not entries:
        return {"titles": {}, "source": "fallback", "cached": False}

    chapters, _, signature, digests = build_chapter_bundle(entries, image_storage)
    expected_ids = [chapter["id"] for chapter in chapters]
    fallback_titles = {chapter["id"]: chapter["title"] for chapter in chapters}
    fallback_response = {"titles": fallback_titles, "source": "fallback", "cached": False}

    if not payload.force_refresh:
        cached = cached_chapter_titles(session, owner_id, year, signature, expected_ids)
        if cached is not None:
            return {"titles": cached, "source": "groq", "cached": True}

    generator = getattr(request.app.state, "memoir_chapter_title_generator", None)
    if generator is None:
        return fallback_response

    lock_key = f"memoir-chapter-titles:{owner_id}:{year}"
    lock_conn = request.app.state.engine.connect().execution_options(isolation_level="AUTOCOMMIT")
    try:
        locked = lock_conn.execute(
            text("SELECT pg_try_advisory_lock(hashtextextended(:key, 0))"),
            {"key": lock_key},
        ).scalar()
        if not locked:
            raise HTTPException(429, "Chapter title generation is already running.", headers={"Retry-After": "5"})

        consume_ai_budget(request, user, session)
        session.rollback()
        try:
            raw_result = generator.generate(digests)
            titles = validate_chapter_titles_for_ids(raw_result, expected_ids)
        except Exception:
            logger.warning("Memoir chapter title generation fell back year=%d chapters=%d", year, len(expected_ids))
            return fallback_response

        revalidate_session_owner(request, session, owner_id)
        latest_entries = entries_for_year(session, owner_id, year)
        _, _, latest_signature, _ = build_chapter_bundle(latest_entries, image_storage)
        if latest_signature != signature:
            return fallback_response

        stmt = insert(MemoirChapterTitles).values(
            user_id=owner_id,
            year=year,
            chapters_signature=signature,
            titles_json=titles,
            source="groq",
        ).on_conflict_do_update(
            index_elements=[MemoirChapterTitles.user_id, MemoirChapterTitles.year],
            set_={
                "chapters_signature": signature,
                "titles_json": titles,
                "source": "groq",
                "updated_at": func.now(),
            },
        )
        session.execute(stmt)
        session.commit()
        return {"titles": titles, "source": "groq", "cached": False}
    finally:
        try:
            lock_conn.execute(
                text("SELECT pg_advisory_unlock(hashtextextended(:key, 0))"),
                {"key": lock_key},
            )
        finally:
            lock_conn.close()
