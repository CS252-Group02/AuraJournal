"""Cross-worker generation locks and recovery for filesystem/DB commit gaps."""
from contextlib import contextmanager
import hashlib
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import JournalImage, JournalImageBlob, PixelArtJob
from app.services.image_storage import DatabaseImageStorage, ImageStorage, validate_storage_key
from app.services.pixellab import PixelArtError, PixelArtRateLimited


class GenerationConflict(PixelArtError):
    status_code = 409
    detail = "Image generation is already in progress for this entry."


@contextmanager
def generation_locks(engine, entry_id: UUID, user_id: UUID | None = None, *, capacity: int | None = None):
    # Session locks survive transaction boundaries. AUTOCOMMIT prevents an idle
    # transaction during network calls. All workers use stable namespaced keys.
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
        namespace = connection.scalar(text("SELECT current_schema()"))
        connection.commit()
        held = []
        try:
            resources = [("entry", entry_id)]
            if user_id is not None:
                resources.append(("user", user_id))
            for kind, identifier in resources:
                key = int.from_bytes(hashlib.sha256(
                    f"aurajournal:pixel-art:{namespace}:{kind}:{identifier}".encode()
                ).digest()[:8], signed=True)
                acquired = connection.scalar(text("SELECT pg_try_advisory_lock(:key)"), {"key": key})
                connection.commit()
                if not acquired:
                    raise GenerationConflict() if kind == "entry" else PixelArtRateLimited()
                held.append(key)
            if capacity is not None:
                for slot in range(capacity):
                    key = int.from_bytes(hashlib.sha256(
                        f"aurajournal:pixel-art:{namespace}:slot:{slot}".encode()
                    ).digest()[:8], signed=True)
                    acquired = connection.scalar(text("SELECT pg_try_advisory_lock(:key)"), {"key": key})
                    connection.commit()
                    if acquired:
                        held.append(key)
                        break
                else:
                    raise PixelArtRateLimited()
            yield
        finally:
            try:
                for key in reversed(held):
                    connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": key})
                    connection.commit()
            except Exception:
                # A pooled connection must never retain a session lock.
                connection.invalidate()
                raise


def _reconcile_database_images(engine, storage: DatabaseImageStorage) -> int:
    removed = 0
    try:
        with Session(engine) as session:
            keys = list(session.scalars(select(JournalImageBlob.storage_key)))
        for key in keys:
            try:
                entry_id, image_id = validate_storage_key(key)
            except ValueError:
                continue
            try:
                with generation_locks(engine, entry_id):
                    with Session(engine) as session:
                        referenced = session.scalar(select(JournalImage.id).where(JournalImage.image_url == key))
                        recoverable = session.scalar(select(PixelArtJob.id).where(
                            PixelArtJob.id == image_id, PixelArtJob.entry_id == entry_id,
                            PixelArtJob.status.in_(["processing", "uncertain"]),
                            PixelArtJob.submitted_at.is_not(None),
                        ))
                    if not referenced and not recoverable:
                        if storage.delete(key):
                            removed += 1
                        else:
                            raise PixelArtError()
            except GenerationConflict:
                continue
    except SQLAlchemyError as error:
        raise PixelArtError() from error
    return removed


def reconcile_images(engine, storage: ImageStorage | DatabaseImageStorage) -> int:
    if isinstance(storage, DatabaseImageStorage):
        return _reconcile_database_images(engine, storage)
    removed = 0
    directory = storage.root / "pixel-art"
    if not directory.exists():
        return removed
    try:
        for path in directory.glob("*/*"):
            if path.suffix not in {".png", ".tmp"}:
                continue
            key = path.with_suffix(".png").relative_to(storage.root).as_posix()
            try:
                validated = storage.path(key)
                entry_id = UUID(validated.parent.name)
            except ValueError:
                continue
            try:
                with generation_locks(engine, entry_id):
                    # Workers publish atomically under the same lock. Only a
                    # complete PNG can be attached or recovered by a job.
                    if path.suffix == ".tmp":
                        if not path.is_symlink() and path.is_file():
                            path.unlink(missing_ok=True)
                            removed += 1
                        continue
                    with Session(engine) as session:
                        referenced = session.scalar(select(JournalImage.id).where(JournalImage.image_url == key))
                        # A completed provider response may have reached disk before
                        # the attachment transaction. Keep it for worker recovery.
                        recoverable = session.scalar(select(PixelArtJob.id).where(
                            PixelArtJob.id == UUID(validated.stem), PixelArtJob.entry_id == entry_id,
                            PixelArtJob.status.in_(["processing", "uncertain"]),
                            PixelArtJob.submitted_at.is_not(None),
                        ))
                    if not referenced and not recoverable:
                        if storage.delete(key):
                            removed += 1
                        else:
                            raise PixelArtError()
            except GenerationConflict:
                continue
    except OSError as error:
        raise PixelArtError() from error
    return removed
