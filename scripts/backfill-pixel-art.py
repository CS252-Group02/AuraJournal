"""Strictly additive PixelLab backfill for entries that do not have an image yet.

Safe to run locally or against Neon (with JOURNAL_IMAGE_STORAGE_BACKEND=database):
never overwrites existing images or ready jobs.

Usage:
  ./.venv/bin/python scripts/backfill-pixel-art.py --limit 40 --reset-failed
"""
from __future__ import annotations

import argparse
from collections import deque
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src" / "backend"))

from dotenv import load_dotenv

load_dotenv(ROOT / ".env")
os.environ["PIXEL_ART_WORKER_ENABLED"] = "false"

from sqlalchemy import func, select, update

from app.main import create_app
from app.models import JournalEntry, JournalImage, PixelArtJob, User
from app.services.pixel_jobs import run_pixel_job_once, schedule_pixel_art, utcnow

DEFAULT_EMAIL = "roommates.demo2026@gmail.com"


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate pixel art only for un-imaged entries.")
    parser.add_argument("--email", default=DEFAULT_EMAIL)
    parser.add_argument("--limit", type=int, default=40)
    parser.add_argument(
        "--reset-failed",
        action="store_true",
        help="Reset non-ready failed/unavailable jobs whose entries still lack an image.",
    )
    args = parser.parse_args()

    app = create_app()
    Session = app.state.session_factory
    try:
        with Session() as s:
            user = s.scalar(select(User).where(User.email == args.email.strip().lower()))
            if user is None:
                raise SystemExit(f"User {args.email} was not found.")

            img_subq = select(JournalImage.entry_id).where(JournalImage.entry_id == JournalEntry.id)
            if args.reset_failed:
                unimaged_ids = select(JournalEntry.id).where(
                    JournalEntry.user_id == user.id, ~img_subq.exists()
                )
                res = s.execute(
                    update(PixelArtJob)
                    .where(
                        PixelArtJob.entry_id.in_(unimaged_ids),
                        PixelArtJob.submitted_at.is_(None),
                        PixelArtJob.status.in_(["failed", "unavailable", "cancelled", "pending"]),
                    )
                    .values(
                        status="pending",
                        error_code=None,
                        attempts=0,
                        attempt_token=None,
                        lease_expires_at=None,
                        available_at=utcnow() + timedelta(minutes=30),
                    )
                )
                s.commit()
                print(f"Reset non-ready jobs without images: {res.rowcount or 0}", flush=True)

            entries = s.scalars(
                select(JournalEntry)
                .where(JournalEntry.user_id == user.id, ~img_subq.exists())
                .order_by(JournalEntry.journal_date.desc(), JournalEntry.created_at.desc(), JournalEntry.id.desc())
                .limit(max(1, args.limit))
            ).all()
            entry_meta = [(e.id, str(e.journal_date), e.title) for e in entries]

        if not entry_meta:
            print("All entries already have pixel art.", flush=True)
            return 0

        print(f"Targeting {len(entry_meta)} un-imaged entries ({entry_meta[-1][1]} .. {entry_meta[0][1]})", flush=True)
        window: deque[float] = deque()
        ready = 0
        failed = 0
        skipped = 0
        stopped = False

        for idx, (eid, jdate, title) in enumerate(entry_meta, 1):
            for attempt in range(2):
                now = time.monotonic()
                while window and now - window[0] >= 62.0:
                    window.popleft()
                if len(window) >= 9:
                    sleep_s = 62.0 - (now - window[0]) + 0.25
                    if sleep_s > 0:
                        time.sleep(sleep_s)
                    now = time.monotonic()
                    while window and now - window[0] >= 62.0:
                        window.popleft()

                with Session() as s:
                    entry = s.get(JournalEntry, eid)
                    if entry is None or entry.image is not None:
                        skipped += 1
                        break
                    target_version = entry.content_version
                    schedule_pixel_art(s, entry, enabled=True)
                    job = s.scalar(
                        select(PixelArtJob).where(
                            PixelArtJob.entry_id == eid,
                            PixelArtJob.source_version == target_version,
                        )
                    )
                    if job is not None and job.status != "ready":
                        if job.submitted_at is None:
                            job.status = "pending"
                            job.error_code = None
                            job.attempt_token = None
                        job.available_at = datetime(2000, 1, 1, tzinfo=timezone.utc)
                        job.lease_expires_at = None
                    s.commit()

                window.append(time.monotonic())
                run_pixel_job_once(app.state)

                with Session() as s:
                    job = s.scalar(
                        select(PixelArtJob).where(
                            PixelArtJob.entry_id == eid,
                            PixelArtJob.source_version == target_version,
                        )
                    )
                    has_img = s.scalar(
                        select(func.count()).select_from(JournalImage).where(JournalImage.entry_id == eid)
                    ) or 0
                    status = job.status if job else None
                    err = job.error_code if job else None
                    submitted = job.submitted_at if job else None

                if has_img or status == "ready":
                    ready += 1
                    break
                if err == "credits_unavailable":
                    print(f"STOP: credits_unavailable at [{idx}/{len(entry_meta)}] {jdate} {title}", flush=True)
                    stopped = True
                    break
                if attempt == 0 and submitted is None:
                    continue
                failed += 1
                print(f"FAIL [{idx}/{len(entry_meta)}] {jdate} {title}: status={status} err={err}", flush=True)
                break

            if stopped:
                break
            if idx % 5 == 0 or idx == len(entry_meta):
                print(f"[{idx}/{len(entry_meta)}] ready={ready} skipped={skipped} failed={failed}", flush=True)

        with Session() as s:
            user_id = s.scalar(select(User.id).where(User.email == args.email.strip().lower()))
            user_entry_ids = select(JournalEntry.id).where(JournalEntry.user_id == user_id)
            img_total = s.scalar(select(func.count()).select_from(JournalImage).where(JournalImage.entry_id.in_(user_entry_ids)))
            print(f"FINAL journal_images={img_total}", flush=True)
        return 0
    finally:
        try:
            with Session() as s:
                user_id = s.scalar(select(User.id).where(User.email == args.email.strip().lower()))
                if user_id is not None:
                    user_entry_ids = select(JournalEntry.id).where(JournalEntry.user_id == user_id)
                    now_utc = utcnow()
                    s.execute(
                        update(PixelArtJob)
                        .where(
                            PixelArtJob.entry_id.in_(user_entry_ids),
                            PixelArtJob.status == "pending",
                            PixelArtJob.available_at > now_utc,
                        )
                        .values(available_at=now_utc)
                    )
                    s.commit()
        finally:
            app.state.engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
