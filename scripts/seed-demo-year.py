"""Seed a full-year demo journal account safely and idempotently.

Usage:
  ./.venv/bin/python scripts/seed-demo-year.py --reset
  ./.venv/bin/python scripts/seed-demo-year.py --wipe-local-test-users --reset
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "backend"))

from dotenv import load_dotenv
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth import password_hasher
from app.config import DEVELOPMENT_USER_ID, database_url, journal_image_storage_dir
from app.database import make_engine
from app.models import (
    AuthSession,
    JournalEntry,
    JournalImage,
    LoginAttempt,
    ReflectionChat,
    User,
    WeeklyReflection,
)
from app.models.journal_entry import PRIMARY_CATEGORIES
from app.passwords import validate_new_password
from app.services.image_lifecycle import reconcile_images
from app.services.image_storage import ImageStorage
from app.services.pixel_jobs import schedule_pixel_art

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA = ROOT / "scripts" / "demo-year-journal.json"
DEFAULT_EMAIL = "roommates.demo2026@gmail.com"
DEFAULT_PASS = "roommates-demo-2026-pass"
LOCAL_TZ = timezone(timedelta(hours=7))


def is_local_database(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host in {"localhost", "127.0.0.1", "::1"}


def parse_entries(raw_entries: list[dict]) -> tuple[list[dict], set[date]]:
    parsed: list[dict] = []
    entry_dates: set[date] = set()
    for idx, item in enumerate(raw_entries, start=1):
        try:
            jdate = date.fromisoformat(item["journal_date"])
            hh, mm = map(int, item.get("time", "20:00").split(":"))
            created_local = datetime.combine(jdate, time(hh, mm), tzinfo=LOCAL_TZ)
        except (KeyError, ValueError, TypeError) as exc:
            raise ValueError(f"Entry #{idx} has invalid date/time: {exc}") from exc

        category = item.get("category")
        if category not in PRIMARY_CATEGORIES:
            raise ValueError(f"Entry #{idx} has invalid category {category!r}")
        content = str(item.get("content", "")).strip()
        if not content:
            raise ValueError(f"Entry #{idx} has empty content")

        title = item.get("title")
        ai_summary = item.get("ai_summary")
        created_utc = created_local.astimezone(timezone.utc)
        parsed.append({
            "journal_date": jdate,
            "category": category,
            "title": title.strip() if isinstance(title, str) and title.strip() else None,
            "content": content,
            "ai_summary": ai_summary.strip() if isinstance(ai_summary, str) and ai_summary.strip() else None,
            "ai_summarized_at": created_utc + timedelta(minutes=5) if ai_summary else None,
            "created_at": created_utc,
            "updated_at": created_utc,
        })
        entry_dates.add(jdate)
    return parsed, entry_dates


def parse_reflections(raw_reflections: list[dict], entry_dates: set[date]) -> list[dict]:
    parsed: list[dict] = []
    for idx, item in enumerate(raw_reflections, start=1):
        start = date.fromisoformat(item["period_start"])
        if start.weekday() != 0:
            raise ValueError(f"Reflection #{idx} period_start {start} is not a Monday")
        summary = str(item.get("summary", "")).strip()
        questions = item.get("questions") or []
        if not summary or len(questions) != 2 or not all(isinstance(q, str) and q.strip() for q in questions):
            raise ValueError(f"Reflection #{idx} requires non-empty summary and 2 non-empty questions")

        source_dates = item.get("source_dates") or []
        if not 1 <= len(source_dates) <= 7:
            raise ValueError(f"Reflection #{idx} source_dates must have 1..7 dates")
        end = start + timedelta(days=6)
        for raw_d in source_dates:
            d = date.fromisoformat(raw_d)
            if not (start <= d <= end):
                raise ValueError(f"Reflection #{idx} source date {d} outside week {start}..{end}")
            if d not in entry_dates:
                raise ValueError(f"Reflection #{idx} source date {d} has no entry in dataset")

        week_end_ts = datetime.combine(end, time(21, 30), tzinfo=LOCAL_TZ).astimezone(timezone.utc)
        parsed.append({
            "period_start": start,
            "summary": summary,
            "questions": [q.strip() for q in questions],
            "source_dates": source_dates,
            "created_at": week_end_ts,
            "updated_at": week_end_ts,
        })
    return parsed


def wipe_local_data(session: Session, target_email: str) -> None:
    session.execute(delete(JournalEntry).where(JournalEntry.user_id == DEVELOPMENT_USER_ID))
    session.execute(delete(WeeklyReflection).where(WeeklyReflection.user_id == DEVELOPMENT_USER_ID))
    session.execute(delete(ReflectionChat).where(ReflectionChat.user_id == DEVELOPMENT_USER_ID))
    session.execute(delete(AuthSession).where(AuthSession.user_id == DEVELOPMENT_USER_ID))

    other_users = session.scalars(
        select(User).where(User.id != DEVELOPMENT_USER_ID, User.email != target_email)
    ).all()
    for u in other_users:
        session.delete(u)
    session.execute(delete(LoginAttempt))
    session.flush()


def reset_user_data(session: Session, user: User) -> None:
    session.execute(delete(JournalEntry).where(JournalEntry.user_id == user.id))
    session.execute(delete(WeeklyReflection).where(WeeklyReflection.user_id == user.id))
    session.execute(delete(ReflectionChat).where(ReflectionChat.user_id == user.id))
    session.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    session.flush()


def schedule_recent_entries(session: Session, user: User, count: int) -> list[date]:
    if count <= 0:
        return []
    recent = session.scalars(
        select(JournalEntry)
        .where(JournalEntry.user_id == user.id)
        .order_by(JournalEntry.journal_date.desc(), JournalEntry.created_at.desc(), JournalEntry.id.desc())
        .limit(count)
    ).all()
    for entry in recent:
        schedule_pixel_art(session, entry, enabled=True)
    return [entry.journal_date for entry in recent]


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed AuraJournal with a 1-year funny roommate journal dataset.")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA, help="Path to JSON dataset.")
    parser.add_argument("--email", default=DEFAULT_EMAIL, help="Demo account email.")
    parser.add_argument("--password", default=DEFAULT_PASS, help="Demo account passphrase (15-128 chars).")
    parser.add_argument("--reset", action="store_true", help="Clear existing entries/reflections/chats for target email before seeding.")
    parser.add_argument("--wipe-local-test-users", action="store_true", help="Delete all other non-system users and wipe development user entries.")
    parser.add_argument("--schedule-recent", type=int, default=0, help="Queue PixelLab jobs for the latest N entries.")
    parser.add_argument("--queue-only", action="store_true", help="Only queue --schedule-recent jobs for existing entries without reseeding.")
    parser.add_argument("--force", action="store_true", help="Allow --wipe-local-test-users or --reset against non-localhost DATABASE_URL.")
    parser.add_argument("--allow-image-wipe", action="store_true", help="Allow --reset to delete existing saved journal images.")
    args = parser.parse_args()

    load_dotenv(ROOT / ".env")
    db_url = database_url()
    if args.wipe_local_test_users and not args.force and not is_local_database(db_url):
        sys.exit("Refusing --wipe-local-test-users on non-local DATABASE_URL without --force.")
    if args.reset and not args.force and not is_local_database(db_url):
        sys.exit("Refusing --reset on non-local DATABASE_URL without --force.")

    email = args.email.strip().lower()
    if not email or "@" not in email:
        sys.exit("Provide a valid --email.")

    if args.queue_only:
        if args.schedule_recent <= 0:
            sys.exit("--queue-only requires --schedule-recent N (N > 0).")
        engine = make_engine(db_url)
        try:
            with Session(engine) as session:
                user = session.scalar(select(User).where(User.email == email))
                if user is None:
                    sys.exit(f"Account {email} was not found.")
                scheduled_dates = schedule_recent_entries(session, user, args.schedule_recent)
                session.commit()
        finally:
            engine.dispose()
        if not scheduled_dates:
            print(f"No entries found for {email}.")
        else:
            print(f"Queued up to {len(scheduled_dates)} pixel-art jobs for {email} ({min(scheduled_dates)} .. {max(scheduled_dates)}).")
        return

    validate_new_password(args.password)

    payload = json.loads(args.data.read_text(encoding="utf-8"))
    entries, entry_dates = parse_entries(payload.get("entries", []))
    reflections = parse_reflections(payload.get("weekly_reflections", []), entry_dates)

    engine = make_engine(db_url)
    try:
        with Session(engine) as session:
            if args.wipe_local_test_users:
                wipe_local_data(session, email)

            user = session.scalar(select(User).where(User.email == email))
            if user is not None:
                if not args.reset:
                    sys.exit(f"Account {email} already exists; re-run with --reset to replace its data.")
                existing_images = session.scalar(
                    select(func.count()).select_from(JournalImage)
                    .join(JournalEntry, JournalImage.entry_id == JournalEntry.id)
                    .where(JournalEntry.user_id == user.id)
                ) or 0
                if existing_images > 0 and not args.allow_image_wipe:
                    sys.exit(
                        f"Refusing --reset: account {email} already has {existing_images} saved image(s). "
                        "Pass --allow-image-wipe to explicitly delete them."
                    )
                reset_user_data(session, user)
                user.password_hash = password_hasher.hash(args.password)
            else:
                user = User(email=email, password_hash=password_hasher.hash(args.password))
                session.add(user)
                session.flush()

            for row in entries:
                session.add(JournalEntry(user_id=user.id, **row))
            for refl in reflections:
                session.add(WeeklyReflection(user_id=user.id, **refl))
            session.flush()
            scheduled_dates = schedule_recent_entries(session, user, args.schedule_recent)
            session.commit()

        removed_images = reconcile_images(engine, ImageStorage(journal_image_storage_dir()))
    finally:
        engine.dispose()

    counts = Counter(e["category"] for e in entries)
    print(f"Seeded account: {email}")
    print(f"Entries inserted: {len(entries)} ({min(entry_dates)} .. {max(entry_dates)})")
    print("Categories:", ", ".join(f"{k}={counts[k]}" for k in PRIMARY_CATEGORIES))
    print(f"Weekly reflections inserted: {len(reflections)}")
    if scheduled_dates:
        print(f"Pixel-art jobs queued: {len(scheduled_dates)} ({min(scheduled_dates)} .. {max(scheduled_dates)})")
    print(f"Orphan image files removed: {removed_images}")


if __name__ == "__main__":
    main()
