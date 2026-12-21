import asyncio
from datetime import date, datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy.orm import Session

from app.models import JournalEntry, JournalImage, User
from test_api import app, request  # noqa: F401 - shared authenticated fixture


def test_streak_event_endpoint_transitions_and_isolation(app):
    # Monday 2026-10-05: POST /api/entries keeps strict EntryResponse (no streak_event)
    day1 = asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "First day entry", "journal_date": "2026-10-05"},
        )
    )
    assert day1.status_code == 201
    assert "streak_event" not in day1.json()
    day1_id = day1.json()["id"]

    se1 = asyncio.run(request(app, "GET", f"/api/recap/streak-event?entry_id={day1_id}"))
    assert se1.status_code == 200
    assert se1.json() == {
        "previous_streak": 0,
        "current_streak": 1,
        "extended_today": True,
        "week_days": [True, False, False, False, False, False, False],
        "today_index": 0,
    }

    # Second entry on same day does not extend streak
    day1_second = asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "Second entry same day", "journal_date": "2026-10-05"},
        )
    )
    assert day1_second.status_code == 201
    day1_second_id = day1_second.json()["id"]
    se1_second = asyncio.run(
        request(app, "GET", f"/api/recap/streak-event?entry_id={day1_second_id}")
    )
    assert se1_second.status_code == 200
    assert se1_second.json() == {
        "previous_streak": 1,
        "current_streak": 1,
        "extended_today": False,
        "week_days": [True, False, False, False, False, False, False],
        "today_index": 0,
    }

    # Querying the earlier entry on day 1 still reports extended_today=True
    se1_again = asyncio.run(request(app, "GET", f"/api/recap/streak-event?entry_id={day1_id}"))
    assert se1_again.status_code == 200
    assert se1_again.json()["extended_today"] is True

    # Consecutive Tuesday 2026-10-06 extends streak to 2
    day2 = asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "Second day entry", "journal_date": "2026-10-06"},
        )
    )
    assert day2.status_code == 201
    day2_id = day2.json()["id"]
    se2 = asyncio.run(request(app, "GET", f"/api/recap/streak-event?entry_id={day2_id}"))
    assert se2.status_code == 200
    assert se2.json() == {
        "previous_streak": 1,
        "current_streak": 2,
        "extended_today": True,
        "week_days": [True, True, False, False, False, False, False],
        "today_index": 1,
    }

    # Unknown or foreign entry_id returns 404
    with Session(app.state.engine) as session:
        other = User(email="other-streak@example.com", password_hash="!disabled")
        foreign = JournalEntry(user=other, content="Foreign streak entry", journal_date=date(2026, 10, 7))
        session.add(foreign)
        session.commit()
        foreign_id = foreign.id

    assert asyncio.run(request(app, "GET", f"/api/recap/streak-event?entry_id={foreign_id}")).status_code == 404
    assert asyncio.run(request(app, "GET", f"/api/recap/streak-event?entry_id={uuid4()}")).status_code == 404


def test_annual_recap_stats_filters_missing_images_and_isolates_user(app):
    # Create entries for authenticated user in 2026
    e1 = asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "one two three", "title": "Morning Walk", "journal_date": "2026-10-03"},
        )
    )
    e2 = asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "four five", "journal_date": "2026-10-04"},
        )
    )
    e3 = asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "six seven eight nine", "journal_date": "2026-11-10"},
        )
    )
    # Entry in another year should not be counted
    asyncio.run(
        request(
            app,
            "POST",
            "/api/entries",
            json={"content": "previous year words", "journal_date": "2025-12-31"},
        )
    )

    e1_id = UUID(e1.json()["id"])
    e2_id = UUID(e2.json()["id"])
    e3_id = UUID(e3.json()["id"])

    valid_img_id = uuid4()
    missing_blob_img_id = uuid4()
    external_img_id = uuid4()

    app.state.image_storage.save(e1_id, valid_img_id, b"\x89PNG\r\n\x1a\n")

    with Session(app.state.engine) as session:
        # Pin created_at to 15:30 UTC -> with tz_offset_minutes=420 (UTC+7), local time is 22:30 (10:30 PM)
        for entry_id in (e1_id, e2_id, e3_id):
            entry = session.get(JournalEntry, entry_id)
            entry.created_at = datetime(2026, 10, 3, 15, 30, tzinfo=timezone.utc)

        session.add(
            JournalImage(
                id=valid_img_id,
                entry_id=e1_id,
                image_url=f"pixel-art/{e1_id}/{valid_img_id}.png",
                file_format="png",
            )
        )
        # Missing file/blob in storage -> must be filtered out
        session.add(
            JournalImage(
                id=missing_blob_img_id,
                entry_id=e2_id,
                image_url=f"pixel-art/{e2_id}/{missing_blob_img_id}.png",
                file_format="png",
            )
        )
        # External/unowned URL -> must be filtered out
        session.add(
            JournalImage(
                id=external_img_id,
                entry_id=e3_id,
                image_url="https://evil.example/image.png",
                file_format="png",
            )
        )

        # Foreign user's 2026 entry + valid image must not leak
        other = User(email="other-recap@example.com", password_hash="!disabled")
        foreign_entry = JournalEntry(
            user=other,
            content="foreign secret words that should never be counted",
            journal_date=date(2026, 10, 5),
            created_at=datetime(2026, 10, 5, 8, 0, tzinfo=timezone.utc),
        )
        session.add(foreign_entry)
        session.flush()
        foreign_img_id = uuid4()
        app.state.image_storage.save(foreign_entry.id, foreign_img_id, b"\x89PNG\r\n\x1a\n")
        session.add(
            JournalImage(
                id=foreign_img_id,
                entry_id=foreign_entry.id,
                image_url=f"pixel-art/{foreign_entry.id}/{foreign_img_id}.png",
                file_format="png",
            )
        )
        session.commit()

    response = asyncio.run(
        request(app, "GET", "/api/recap/annual?year=2026&tz_offset_minutes=420")
    )
    assert response.status_code == 200
    data = response.json()

    assert data["year"] == 2026
    assert data["totalPages"] == 3
    assert data["activeDays"] == 3
    assert data["totalWords"] == 9
    assert data["longestStreak"] == 2
    assert data["longestStreakRange"] == "Oct 3 – Oct 4"
    assert data["monthlyCounts"] == [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0]
    assert data["peakHourLabel"] == "10:30 PM"
    assert data["peakWindowLabel"] == "Quiet night writer"
    assert data["archetypeTitle"] == "The Night Owl"
    assert "10:30 PM" in data["archetypeLine"]
    assert data["illustrations"] == [
        {
            "id": str(valid_img_id),
            "src": f"/api/entries/{e1_id}/pixel-art/content",
            "caption": "Morning Walk",
            "date": "Oct 03",
        }
    ]


def test_annual_recap_empty_year(app):
    response = asyncio.run(request(app, "GET", "/api/recap/annual?year=2024"))
    assert response.status_code == 200
    data = response.json()
    assert data["year"] == 2024
    assert data["totalPages"] == 0
    assert data["activeDays"] == 0
    assert data["totalWords"] == 0
    assert data["longestStreak"] == 0
    assert data["longestStreakRange"] == "—"
    assert data["monthlyCounts"] == [0] * 12
    assert data["peakHourLabel"] == "—"
    assert data["peakWindowLabel"] == "—"
    assert data["illustrations"] == []
