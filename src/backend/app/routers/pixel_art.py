from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.database import get_session
from app.models import JournalEntry, JournalImage, PixelArtJob, User
from app.schemas.entries import JournalDate
from app.schemas.pixel_art import (
    DatedPixelArt, PixelArtMetadata, PixelArtRequest, PixelArtResponse,
    PixelMemoryDay, PixelMemoryEntry, PixelMemoryFeed, PixelArtStatusResponse,
)
from app.services.journal_images import (
    has_owned_image_reference, recent_journal_images, recent_journal_memories,
)
from app.services.pixel_status import artwork_retry_available, generation_status, is_retryable_job
from app.services.pixel_jobs import schedule_pixel_art
from app.services.pixellab import PixelArtError
from app.limits import consume

router = APIRouter(prefix="/api/entries", tags=["pixel art"])


def service_error(error: PixelArtError) -> HTTPException:
    headers = {"Retry-After": "30"} if error.status_code == 429 else None
    return HTTPException(error.status_code, error.detail, headers=headers)


def owned(session, entry_id, user_id, *, lock=False):
    statement = select(JournalEntry).where(JournalEntry.id == entry_id, JournalEntry.user_id == user_id)
    if lock:
        statement = statement.with_for_update()
    entry = session.scalar(statement)
    if entry is None:
        raise HTTPException(404, "Journal entry was not found.")
    return entry


def metadata(image: JournalImage) -> PixelArtResponse:
    if not has_owned_image_reference(image):
        raise HTTPException(404, "Journal image was not found.")
    return PixelArtResponse(entry_id=image.entry_id, image=PixelArtMetadata(
        id=image.id, created_at=image.created_at,
        content_url=f"/api/entries/{image.entry_id}/pixel-art/content",
    ))


def current_job(session, entry):
    return session.scalar(select(PixelArtJob).where(
        PixelArtJob.entry_id == entry.id, PixelArtJob.source_version == entry.content_version,
    ))


def encode_status(state, entry, job):
    available = artwork_retry_available(state) and state.pixel_worker_enabled
    has_image = entry.image is not None and has_owned_image_reference(entry.image)
    return PixelArtStatusResponse(
        entry_id=entry.id, journal_date=entry.journal_date,
        image=metadata(entry.image).image if has_image else None,
        generation=generation_status(state.image_storage, entry.image, job, retry_available=available),
        requestable=available and entry.image is None and job is None,
    )


@router.post("/{entry_id}/pixel-art/request", response_model=PixelArtStatusResponse, status_code=202)
def request_pixel_art(entry_id: UUID, payload: PixelArtRequest, request: Request,
                      user: User = Depends(current_user), session: Session = Depends(get_session)):
    state, owner = request.app.state, user.id
    entry = owned(session, entry_id, owner)
    job = current_job(session, entry)
    if entry.image is not None or job is not None:
        return encode_status(state, entry, job)
    if not artwork_retry_available(state) or not state.pixel_worker_enabled:
        raise HTTPException(503, "Artwork generation is unavailable. Your journal is saved.")
    session.rollback()
    consume(session, [(f"pixel:request:user:{owner}", 10, 60)])
    entry = owned(session, entry_id, owner, lock=True)
    session.refresh(entry)
    job = current_job(session, entry)
    if entry.image is None and job is None:
        schedule_pixel_art(session, entry, enabled=True)
        job = current_job(session, entry)
    result = encode_status(state, entry, job)
    session.commit()
    return result


@router.post("/{entry_id}/pixel-art", response_model=PixelArtResponse,
             response_model_exclude_none=True, deprecated=True,
             responses={409: {"description": "Automatic job pending or processing"},
                        503: {"description": "Generation unavailable or terminal"}})
def generate_pixel_art(entry_id: UUID, payload: PixelArtRequest,
                       user: User = Depends(current_user), session: Session = Depends(get_session)):
    """Deprecated compatibility check. It never schedules or submits AI work."""
    entry = owned(session, entry_id, user.id)
    if entry.image is not None:
        return metadata(entry.image)
    job = session.scalar(select(PixelArtJob).where(
        PixelArtJob.entry_id == entry_id, PixelArtJob.source_version == entry.content_version,
    ))
    if job is not None and job.status in {"pending", "processing"}:
        raise HTTPException(409, "Automatic image generation is queued or running. Check for a saved image.",
                            headers={"Retry-After": "5"})
    raise HTTPException(503, "Automatic image generation is unavailable. Your journal is saved.")


@router.post("/{entry_id}/pixel-art/retry", response_model=PixelArtStatusResponse)
def retry_pixel_art(entry_id: UUID, payload: PixelArtRequest, request: Request,
                    user: User = Depends(current_user), session: Session = Depends(get_session)):
    entry = owned(session, entry_id, user.id, lock=True)
    job = session.scalar(select(PixelArtJob).where(
        PixelArtJob.entry_id == entry.id, PixelArtJob.source_version == entry.content_version,
    ).with_for_update())
    if not is_retryable_job(entry.image, job):
        raise HTTPException(409, "This artwork cannot be retried safely.")
    state = request.app.state
    if not artwork_retry_available(state) or not state.pixel_worker_enabled:
        raise HTTPException(503, "Artwork generation is unavailable. Please try again later.")
    # Apply the same shared budgets to explicit retries. consume commits, so
    # release locks first, then reacquire and recheck eligibility atomically.
    owner_id, job_id = user.id, job.id
    session.rollback()
    consume(session, [(f"pixel:retry:user:{owner_id}", 10, 60)])
    entry = owned(session, entry_id, owner_id, lock=True)
    job = session.scalar(select(PixelArtJob).where(
        PixelArtJob.entry_id == entry.id, PixelArtJob.source_version == entry.content_version,
    ).with_for_update())
    if not is_retryable_job(entry.image, job) or job.id != job_id:
        raise HTTPException(409, "This artwork cannot be retried safely.")
    if not artwork_retry_available(state):
        raise HTTPException(503, "Artwork generation is unavailable. Please try again later.")
    from app.auth import utcnow
    job.status, job.error_code, job.attempts = "pending", None, 0
    job.attempt_token, job.lease_expires_at, job.available_at = None, None, utcnow()
    session.commit()
    return PixelArtStatusResponse(entry_id=entry.id, journal_date=entry.journal_date,
                                  image=None, generation=generation_status(state.image_storage, None, job, retry_available=True))


@router.get("/pixel-art/recent", response_model=list[DatedPixelArt])
def recent_pixel_art(as_of: JournalDate, user: User = Depends(current_user),
                     session: Session = Depends(get_session)):
    return [
        DatedPixelArt(journal_date=day, entry_id=image.entry_id, image=metadata(image).image)
        for day, image in recent_journal_images(session, user.id, as_of)
        if has_owned_image_reference(image)
    ]


@router.get("/pixel-art/memories", response_model=PixelMemoryFeed)
def pixel_memories(as_of: JournalDate, request: Request, user: User = Depends(current_user),
                   session: Session = Depends(get_session)):
    groups = {}
    state = request.app.state
    retry_available = artwork_retry_available(state) and state.pixel_worker_enabled
    for day, entry_id, image, job in recent_journal_memories(session, user.id, as_of, include_jobs=True):
        available = image is not None and has_owned_image_reference(image)
        groups.setdefault(day, []).append(PixelMemoryEntry(
            entry_id=entry_id, image=metadata(image).image if available else None,
            generation=generation_status(state.image_storage, image, job, retry_available=retry_available),
        ))
    return PixelMemoryFeed(as_of=as_of, days=[
        PixelMemoryDay(journal_date=day, entries=entries) for day, entries in groups.items()
    ])


@router.get("/{entry_id}/pixel-art/status", response_model=PixelArtStatusResponse)
def get_pixel_art_status(entry_id: UUID, request: Request, user: User = Depends(current_user),
                         session: Session = Depends(get_session)):
    entry = owned(session, entry_id, user.id)
    return encode_status(request.app.state, entry, current_job(session, entry))


@router.get("/{entry_id}/pixel-art", response_model=PixelArtResponse, response_model_exclude_none=True)
def get_pixel_art(entry_id: UUID, user: User = Depends(current_user), session: Session = Depends(get_session)):
    entry = owned(session, entry_id, user.id)
    if entry.image is None:
        raise HTTPException(404, "Journal image was not found.")
    return metadata(entry.image)


@router.get("/{entry_id}/pixel-art/content")
def get_pixel_art_content(entry_id: UUID, request: Request,
                          user: User = Depends(current_user), session: Session = Depends(get_session)):
    entry = owned(session, entry_id, user.id, lock=True)
    if entry.image is None or not has_owned_image_reference(entry.image):
        raise HTTPException(404, "Journal image was not found.")
    try:
        data = request.app.state.image_storage.read(entry.image.image_url)
    except PixelArtError as error:
        raise service_error(error) from error
    if data is None:
        raise HTTPException(404, "Journal image was not found.")
    return Response(data, media_type="image/png", headers={"X-Content-Type-Options": "nosniff"})
