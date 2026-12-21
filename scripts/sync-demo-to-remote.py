"""Copy the local demo journal account and its generated PNGs to a remote PostgreSQL DB.

Default mode is strictly additive: existing remote entries, reflections,
images, and blobs are never overwritten or deleted. Passing ``--reset``
refuses to delete existing remote images unless ``--allow-image-wipe`` is also
supplied.

Usage:
  TARGET_DATABASE_URL="postgresql+psycopg://..." ./.venv/bin/python scripts/sync-demo-to-remote.py
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "backend"))

from dotenv import load_dotenv
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import database_url, journal_image_storage_dir
from app.database import make_engine
from app.models import (
    JournalEntry,
    JournalImage,
    JournalImageBlob,
    PixelArtJob,
    User,
    WeeklyReflection,
)
from app.services.image_storage import ImageStorage

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_EMAIL = "roommates.demo2026@gmail.com"


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync local demo account and PNGs to remote DB.")
    parser.add_argument("--email", default=DEFAULT_EMAIL)
    parser.add_argument("--target-url", default="")
    parser.add_argument("--reset", action="store_true", help="Replace existing remote user data.")
    parser.add_argument(
        "--allow-image-wipe",
        action="store_true",
        help="Allow --reset to delete existing remote journal_images and blobs.",
    )
    args = parser.parse_args()

    load_dotenv(ROOT / ".env")
    source_url = database_url()
    target_url = args.target_url.strip() or os.environ.get("TARGET_DATABASE_URL", "").strip()
    if not target_url:
        raise SystemExit("TARGET_DATABASE_URL or --target-url is required.")

    src_engine = make_engine(source_url)
    dst_engine = make_engine(target_url)
    storage = ImageStorage(journal_image_storage_dir())

    try:
        with Session(src_engine) as src:
            user = src.scalar(select(User).where(User.email == args.email))
            if user is None:
                raise SystemExit("Source demo user not found in local database.")
            entries = list(src.scalars(
                select(JournalEntry).where(JournalEntry.user_id == user.id)
                .order_by(JournalEntry.journal_date, JournalEntry.created_at, JournalEntry.id)
            ))
            entry_ids = [e.id for e in entries]
            images = list(src.scalars(
                select(JournalImage).where(JournalImage.entry_id.in_(entry_ids))
            )) if entry_ids else []
            jobs = list(src.scalars(
                select(PixelArtJob).where(PixelArtJob.entry_id.in_(entry_ids))
            )) if entry_ids else []
            reflections = list(src.scalars(
                select(WeeklyReflection).where(WeeklyReflection.user_id == user.id)
            ))

            user_data = {
                "id": user.id,
                "email": user.email,
                "password_hash": user.password_hash,
                "created_at": user.created_at,
                "updated_at": user.updated_at,
            }
            entry_rows = [
                {
                    "id": e.id,
                    "user_id": e.user_id,
                    "journal_date": e.journal_date,
                    "category": e.category,
                    "title": e.title,
                    "content": e.content,
                    "ai_summary": e.ai_summary,
                    "ai_reflection_question": e.ai_reflection_question,
                    "ai_summarized_at": e.ai_summarized_at,
                    "content_version": e.content_version,
                    "created_at": e.created_at,
                    "updated_at": e.updated_at,
                }
                for e in entries
            ]
            reflection_rows = [
                {
                    "user_id": r.user_id,
                    "period_start": r.period_start,
                    "summary": r.summary,
                    "questions": r.questions,
                    "source_dates": r.source_dates,
                    "created_at": r.created_at,
                    "updated_at": r.updated_at,
                }
                for r in reflections
            ]
            image_rows = []
            blob_by_key: dict[str, tuple[bytes, object]] = {}
            for img in images:
                data = storage.read(img.image_url)
                if data is None:
                    continue
                image_rows.append({
                    "id": img.id,
                    "entry_id": img.entry_id,
                    "image_url": img.image_url,
                    "file_format": img.file_format,
                    "created_at": img.created_at,
                })
                blob_by_key[img.image_url] = (data, img.created_at)
            job_rows = [
                {
                    "id": j.id,
                    "entry_id": j.entry_id,
                    "source_version": j.source_version,
                    "status": j.status,
                    "attempts": j.attempts,
                    "error_code": j.error_code,
                    "attempt_token": j.attempt_token,
                    "submitted_at": j.submitted_at,
                    "lease_expires_at": j.lease_expires_at,
                    "available_at": j.available_at,
                    "created_at": j.created_at,
                    "updated_at": j.updated_at,
                }
                for j in jobs
            ]

        with Session(dst_engine) as dst:
            existing = dst.scalar(select(User).where(User.email == args.email))
            if existing is not None and args.reset:
                existing_entry_ids = list(dst.scalars(
                    select(JournalEntry.id).where(JournalEntry.user_id == existing.id)
                ))
                remote_image_count = 0
                remote_blob_count = 0
                old_keys: list[str] = []
                if existing_entry_ids:
                    old_keys = list(dst.scalars(
                        select(JournalImage.image_url).where(JournalImage.entry_id.in_(existing_entry_ids))
                    ))
                    remote_image_count = len(old_keys)
                    if old_keys:
                        remote_blob_count = dst.scalar(
                            select(func.count()).select_from(JournalImageBlob)
                            .where(JournalImageBlob.storage_key.in_(old_keys))
                        ) or 0
                if (remote_image_count > 0 or remote_blob_count > 0) and not args.allow_image_wipe:
                    raise SystemExit(
                        f"Refusing --reset: remote account already has {remote_image_count} image(s) "
                        f"and {remote_blob_count} blob(s). Re-run without --reset for safe additive sync, "
                        "or pass --allow-image-wipe to explicitly wipe them."
                    )
                if old_keys:
                    dst.execute(delete(JournalImageBlob).where(JournalImageBlob.storage_key.in_(old_keys)))
                dst.delete(existing)
                dst.flush()
                existing = None

            if existing is None:
                dst.add(User(**user_data))
                dst.flush()
                target_user_id = user_data["id"]
                existing_blobs = set(dst.scalars(
                    select(JournalImageBlob.storage_key)
                    .where(JournalImageBlob.storage_key.in_(list(blob_by_key.keys())))
                )) if blob_by_key else set()
                for row in entry_rows:
                    dst.add(JournalEntry(**row))
                dst.flush()
                for row in reflection_rows:
                    dst.add(WeeklyReflection(**row))
                images_added = 0
                images_skipped_existing = 0
                blobs_added = 0
                for row in image_rows:
                    if row["image_url"] in existing_blobs:
                        images_skipped_existing += 1
                        continue
                    dst.add(JournalImage(**row))
                    data, created_at = blob_by_key[row["image_url"]]
                    dst.add(JournalImageBlob(storage_key=row["image_url"], data=data, created_at=created_at))
                    existing_blobs.add(row["image_url"])
                    images_added += 1
                    blobs_added += 1
                for row in job_rows:
                    dst.add(PixelArtJob(**row))
                dst.commit()
                print(
                    f"Synced demo account: entries_added={len(entry_rows)} "
                    f"reflections_added={len(reflection_rows)} "
                    f"images_added={images_added} "
                    f"images_skipped_existing={images_skipped_existing} "
                    f"blobs_added={blobs_added} "
                    f"jobs_added={len(job_rows)}"
                )
                return 0

            # Safe additive merge into existing remote account (never overwrites images/blobs/entries).
            target_user_id = existing.id
            remote_entries = list(dst.scalars(
                select(JournalEntry).where(JournalEntry.user_id == target_user_id)
            ))
            by_id = {e.id: e for e in remote_entries}
            by_sig = {(e.journal_date, e.title or "", e.content): e for e in remote_entries}
            entry_id_map: dict[object, object] = {}
            entries_added = 0
            for row in entry_rows:
                matched = by_id.get(row["id"]) or by_sig.get((row["journal_date"], row["title"] or "", row["content"]))
                if matched is not None:
                    entry_id_map[row["id"]] = matched.id
                else:
                    new_row = {**row, "user_id": target_user_id}
                    dst.add(JournalEntry(**new_row))
                    entry_id_map[row["id"]] = row["id"]
                    entries_added += 1
            dst.flush()

            existing_periods = set(dst.scalars(
                select(WeeklyReflection.period_start).where(WeeklyReflection.user_id == target_user_id)
            ))
            reflections_added = 0
            for row in reflection_rows:
                if row["period_start"] in existing_periods:
                    continue
                dst.add(WeeklyReflection(**{**row, "user_id": target_user_id}))
                existing_periods.add(row["period_start"])
                reflections_added += 1

            target_entry_ids = list(set(entry_id_map.values()))
            imaged_entries = set(dst.scalars(
                select(JournalImage.entry_id).where(JournalImage.entry_id.in_(target_entry_ids))
            )) if target_entry_ids else set()
            existing_blobs = set(dst.scalars(select(JournalImageBlob.storage_key)))

            images_added = 0
            images_skipped_existing = 0
            blobs_added = 0
            for row in image_rows:
                target_entry_id = entry_id_map[row["entry_id"]]
                if target_entry_id in imaged_entries:
                    images_skipped_existing += 1
                    continue
                target_key = f"pixel-art/{target_entry_id}/{row['id']}.png"
                if target_key in existing_blobs:
                    images_skipped_existing += 1
                    continue
                data, created_at = blob_by_key[row["image_url"]]
                dst.add(JournalImage(
                    id=row["id"],
                    entry_id=target_entry_id,
                    image_url=target_key,
                    file_format=row["file_format"],
                    created_at=created_at,
                ))
                dst.add(JournalImageBlob(storage_key=target_key, data=data, created_at=created_at))
                imaged_entries.add(target_entry_id)
                existing_blobs.add(target_key)
                images_added += 1
                blobs_added += 1

            existing_job_keys = set(dst.execute(
                select(PixelArtJob.entry_id, PixelArtJob.source_version)
                .where(PixelArtJob.entry_id.in_(target_entry_ids))
            ).all()) if target_entry_ids else set()
            jobs_added = 0
            for row in job_rows:
                target_entry_id = entry_id_map[row["entry_id"]]
                if (target_entry_id, row["source_version"]) in existing_job_keys:
                    continue
                dst.add(PixelArtJob(**{**row, "entry_id": target_entry_id}))
                existing_job_keys.add((target_entry_id, row["source_version"]))
                jobs_added += 1
            dst.commit()

        print(
            f"Synced demo account (additive): entries_added={entries_added} "
            f"reflections_added={reflections_added} "
            f"images_added={images_added} "
            f"images_skipped_existing={images_skipped_existing} "
            f"blobs_added={blobs_added} "
            f"jobs_added={jobs_added}"
        )
        return 0
    finally:
        src_engine.dispose()
        dst_engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
