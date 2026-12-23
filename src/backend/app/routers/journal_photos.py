from io import BytesIO
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from PIL import Image, ImageOps
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.auth import current_user, revalidate_session_owner
from app.database import get_session
from app.models import JournalEntry, JournalPhoto, User
from app.schemas.entries import PhotoMetadata

router = APIRouter(prefix="/api/entries/{entry_id}/photos", tags=["journal photos"])
MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 24_000_000
FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}


def normalize_photo(raw: bytearray, expected: str) -> tuple[bytes, bytes]:
    try:
        with Image.open(BytesIO(raw), formats=list(FORMATS.values())) as source:
            if source.format != expected or getattr(source, "is_animated", False):
                raise HTTPException(415, "Choose a still JPEG, PNG, or WebP photo.")
            if source.width * source.height > MAX_PIXELS:
                raise HTTPException(413, "Choose a photo with at most 24 megapixels.")
            image = ImageOps.exif_transpose(source).convert("RGBA")
            image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            clean = Image.new("RGB", image.size, "white")
            clean.paste(image, mask=image.getchannel("A"))
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        raise HTTPException(413, "Choose a photo with at most 24 megapixels.") from error
    except (OSError, ValueError, SyntaxError) as error:
        raise HTTPException(422, "Could not read that photo. Choose another file.") from error
    full, small = BytesIO(), BytesIO()
    clean.save(full, "JPEG", quality=86, optimize=True)
    clean.thumbnail((320, 320), Image.Resampling.LANCZOS)
    clean.save(small, "JPEG", quality=82, optimize=True)
    return full.getvalue(), small.getvalue()


def owner_query(entry_id, owner):
    return select(JournalEntry.id).where(JournalEntry.id == entry_id, JournalEntry.user_id == owner)


def lock_entry(session, entry_id, owner):
    if session.scalar(owner_query(entry_id, owner).with_for_update()) is None:
        raise HTTPException(404, "Journal entry was not found.")


def missing_photo():
    return HTTPException(404, "Journal photo was not found.")


async def read_upload(request):
    media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media_type not in FORMATS:
        raise HTTPException(415, "Choose a JPEG, PNG, or WebP photo.")
    size = request.headers.get("content-length", "")
    if size.isdecimal() and (len(size) > 12 or int(size) > MAX_BYTES):
        raise HTTPException(413, "Choose a photo up to 5 MB.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Choose a photo up to 5 MB.")
        data.extend(chunk)
    return await run_in_threadpool(normalize_photo, data, FORMATS[media_type])


def save_photo(session, request, owner, entry_id, photo_id, replace, data):
    revalidate_session_owner(request, session, owner)
    lock_entry(session, entry_id, owner)
    photos = list(session.scalars(select(JournalPhoto).where(JournalPhoto.entry_id == entry_id)))
    photo = next((item for item in photos if item.id == photo_id), None)
    if replace:
        if photo is None:
            raise missing_photo()
    elif photo is not None:
        return PhotoMetadata.model_validate(photo)
    else:
        if len(photos) >= 4:
            raise HTTPException(409, "A journal can have up to four photos.")
        if session.get(JournalPhoto, photo_id) is not None:
            raise HTTPException(409, "Could not add that photo. Select it again.")
        photo = JournalPhoto(id=photo_id, entry_id=entry_id,
                             position=max((item.position for item in photos), default=-1) + 1)
        session.add(photo)
    photo.revision = uuid4()
    photo.data, photo.thumbnail = data
    result = PhotoMetadata.model_validate(photo)
    session.commit()
    return result


async def upload(entry_id, photo_id, request, session, user, *, replace=False):
    owner = user.id
    if session.scalar(owner_query(entry_id, owner)) is None:
        raise HTTPException(404, "Journal entry was not found.")
    session.rollback()
    data = await read_upload(request)
    return await run_in_threadpool(save_photo, session, request, owner, entry_id, photo_id, replace, data)


@router.post("/{photo_id}", response_model=PhotoMetadata, status_code=201)
async def add_photo(entry_id: UUID, photo_id: UUID, request: Request,
                    session: Session = Depends(get_session), user: User = Depends(current_user)):
    return await upload(entry_id, photo_id, request, session, user)


@router.patch("/{photo_id}", response_model=PhotoMetadata)
async def replace_photo(entry_id: UUID, photo_id: UUID, request: Request,
                        session: Session = Depends(get_session), user: User = Depends(current_user)):
    return await upload(entry_id, photo_id, request, session, user, replace=True)


@router.delete("/{photo_id}", status_code=204)
def remove_photo(entry_id: UUID, photo_id: UUID,
                 session: Session = Depends(get_session), user: User = Depends(current_user)):
    lock_entry(session, entry_id, user.id)
    photo = session.scalar(select(JournalPhoto).where(JournalPhoto.id == photo_id, JournalPhoto.entry_id == entry_id))
    if photo is not None:
        session.delete(photo)
    session.commit()
    return Response(status_code=204)


@router.get("/{photo_id}/content")
@router.get("/{photo_id}/thumbnail")
def photo_content(entry_id: UUID, photo_id: UUID, request: Request,
                  session: Session = Depends(get_session), user: User = Depends(current_user)):
    column = JournalPhoto.thumbnail if request.url.path.endswith("/thumbnail") else JournalPhoto.data
    data = session.scalar(select(column).join(JournalEntry, JournalEntry.id == JournalPhoto.entry_id).where(
        JournalPhoto.id == photo_id, JournalPhoto.entry_id == entry_id, JournalEntry.user_id == user.id,
    ))
    if data is None:
        raise missing_photo()
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "no-store"})
