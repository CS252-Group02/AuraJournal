import asyncio
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4
from unittest.mock import Mock

import pytest
from sqlalchemy.orm import Session

from app.models import JournalEntry, MemoirTitle, User
from app.schemas.memoir import MemoirResponse
from app.services.memoir import _build_chapters, _build_recap
from app.services._groq import AIServiceUnavailableError
from test_api import app, request  # noqa: F401 - shared authenticated fixture


@pytest.mark.parametrize(("text", "generated"), [
    ("I planted mint on the balcony.", ["Mint on the Balcony", "Morning Watering", "Green at the Window"]),
    ("Mình trồng bạc hà ngoài ban công.", ["Bạc Hà Ngoài Ban Công", "Tưới Cây Buổi Sáng", "Màu Xanh Bên Cửa"]),
])
def test_book_title_suggestions_sample_only_owned_moments_in_selected_year(app, text, generated):
    generator = Mock(generate=Mock(return_value={"titles": generated}))
    app.state.memoir_book_title_generator = generator
    path = "/api/memoir/2026/title-suggestions"
    empty = asyncio.run(request(app, "POST", path, json={}))
    assert empty.json()["titles"][0] == "My 2026 Journal"
    generator.generate.assert_not_called()

    with Session(app.state.engine) as session:
        other = User(email="private-book-moment@example.test", password_hash="!disabled")
        session.add(other)
        session.flush()
        session.add_all([
            JournalEntry(user_id=other.id, content="Another writer's secret", journal_date=date(2026, 1, 1)),
            JournalEntry(user_id=app.user_id, content="Different year", journal_date=date(2025, 12, 31)),
            *(JournalEntry(user_id=app.user_id, category="personal", content=f"{text} {i} " + "z" * 240,
                           journal_date=date(2026, i, 1)) for i in range(1, 11)),
        ])
        session.commit()

    recap = asyncio.run(request(app, "GET", "/api/memoir/2026")).json()["recap"]
    assert recap["recommendedTitles"][0] == text.rstrip(".")
    generator.generate.assert_not_called()
    result = asyncio.run(request(app, "POST", path, json={}))
    assert result.status_code == 200 and result.json()["titles"] == generated
    moments, = generator.generate.call_args.args
    assert len(moments) == 6
    assert [moments[0]["date"], moments[-1]["date"]] == ["2026-01-01", "2026-10-01"]
    assert all(moment["excerpt"].startswith(text) and len(moment["excerpt"]) <= 180 for moment in moments)


def test_book_title_suggestions_fall_back_for_invalid_output_and_provider_failure(app):
    entry = asyncio.run(request(app, "POST", "/api/entries", json={
        "journal_date": "2026-06-12", "content": "A library walk with my friend.",
    }))
    assert entry.status_code == 201
    path = "/api/memoir/2026/title-suggestions"
    generator = Mock(generate=Mock(return_value={"titles": ["A Year of Work", "Library Walk", "Another Page"]}))
    app.state.memoir_book_title_generator = generator
    invalid = asyncio.run(request(app, "POST", path, json={}))
    assert invalid.json()["titles"][0] == "A library walk with my friend"
    generator.generate.side_effect = AIServiceUnavailableError("private provider message")
    unavailable = asyncio.run(request(app, "POST", path, json={}))
    assert unavailable.status_code == 200 and unavailable.json() == invalid.json()


def test_memoir_builder_handles_empty_and_very_few_entries_without_samples():
    empty = MemoirResponse.model_validate({
        "recap": _build_recap([], 2026, 0, 0),
        "chapters": _build_chapters([]),
        "savedTitle": None,
    })
    assert empty.recap.pagesWritten == 0
    assert empty.recap.chapterCount == 0
    assert empty.chapters == []

    entry = JournalEntry(
        id=uuid4(),
        user_id=uuid4(),
        title="First page",
        content="A quiet first page.",
        category="personal",
        journal_date=date(2026, 1, 3),
        created_at=datetime(2026, 1, 3, 20, tzinfo=timezone.utc),
    )
    chapters = _build_chapters([entry])
    one = MemoirResponse.model_validate({
        "recap": _build_recap([entry], 2026, 420, len(chapters)),
        "chapters": chapters,
        "savedTitle": None,
    })
    assert one.recap.pagesWritten == 1
    assert one.recap.favoriteHour == "3:00 AM"
    assert len(one.chapters) == 1
    assert len(one.chapters[0].arcs) == 1
    assert one.chapters[0].arcs[0].heroStory.title == "First page"


def test_memoir_empty_and_single_entry_are_valid(app):
    empty = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert empty.status_code == 200
    assert empty.json()["chapters"] == []
    assert empty.json()["recap"]["pagesWritten"] == 0
    assert empty.json()["recap"]["longestStreakDays"] == 0
    assert len(empty.json()["recap"]["recommendedTitles"]) == 3

    with Session(app.state.engine) as session:
        session.add(JournalEntry(
            user_id=app.user_id,
            title="First page",
            content="A quiet first page for the new year.",
            category="personal",
            journal_date=date(2026, 1, 3),
            created_at=datetime(2026, 1, 3, 10, tzinfo=timezone.utc),
        ))
        session.commit()

    one = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert one.status_code == 200
    data = one.json()
    assert data["recap"]["pagesWritten"] == 1
    assert len(data["chapters"]) == 1
    assert len(data["chapters"][0]["arcs"]) == 1
    assert data["chapters"][0]["arcs"][0]["heroStory"]["title"] == "First page"


def test_memoir_returns_full_owner_chapters_and_recap_data(app):
    with Session(app.state.engine) as session:
        for index in range(30):
            day = date(2026, 1, 1) + timedelta(days=index)
            session.add(JournalEntry(
                user_id=app.user_id,
                title=f"Moment {index + 1}",
                content=f"Private chapter thought {index + 1}. I kept building a quiet habit.",
                category=("work", "personal", "habits", "study", "other")[index % 5],
                journal_date=day,
                created_at=datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=20),
            ))
        foreign = User(email="memoir-other@example.test", password_hash="!disabled")
        session.add(foreign)
        session.flush()
        session.add(JournalEntry(
            user_id=foreign.id,
            title="Foreign page",
            content="This entry must remain private.",
            journal_date=date(2026, 1, 4),
        ))
        session.commit()

    response = asyncio.run(request(app, "GET", "/api/memoir/2026?tz_offset_minutes=420"))
    assert response.status_code == 200
    data = response.json()
    assert data["recap"]["year"] == 2026
    assert data["recap"]["pagesWritten"] == 30
    assert data["recap"]["daysShownUp"] == 30
    assert data["recap"]["favoriteHour"] == "3:00 AM"
    assert data["recap"]["chapterCount"] == len(data["chapters"])
    assert 1 <= len(data["chapters"]) <= 5
    assert all(1 <= len(chapter["arcs"]) <= 5 for chapter in data["chapters"])
    stories = [story for chapter in data["chapters"] for arc in chapter["arcs"] for story in arc["sideStories"]]
    assert len(stories) == 30
    assert all(story["fullText"] and story["id"] != "Foreign page" for story in stories)
    assert all(arc["heroStory"]["id"] in {story["id"] for story in arc["sideStories"]}
               for chapter in data["chapters"] for arc in chapter["arcs"])
    assert len(data["recap"]["monthlyStats"]) == 12
    assert [item["id"] for item in data["recap"]["categories"]] == ["personal", "study", "work", "habits", "other"]
    assert sum(item["percent"] for item in data["recap"]["categories"]) == 100


def test_memoir_title_persists_per_user_and_requires_browser_csrf(app):
    denied = asyncio.run(request(app, "POST", "/api/memoir/2026/title", json={"title": "My book"},
                                 headers={"Origin": "http://localhost:5173"}))
    assert denied.status_code == 403
    denied_delete = asyncio.run(request(app, "DELETE", "/api/memoir/2026/title",
                                         headers={"Origin": "http://localhost:5173"}))
    assert denied_delete.status_code == 403

    saved = asyncio.run(request(app, "POST", "/api/memoir/2026/title", json={"title": "  A Quiet Year  "}))
    assert saved.status_code == 200
    assert saved.json() == {"title": "A Quiet Year"}
    assert asyncio.run(request(app, "POST", "/api/memoir/2026/title", json={"title": ""})).status_code == 422

    with Session(app.state.engine) as session:
        record = session.query(MemoirTitle).filter_by(user_id=app.user_id, year=2026).one()
        assert record.title == "A Quiet Year"

    loaded = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert loaded.json()["savedTitle"] == "A Quiet Year"
    deleted = asyncio.run(request(app, "DELETE", "/api/memoir/2026/title", json={}))
    assert deleted.status_code == 204
    assert asyncio.run(request(app, "GET", "/api/memoir/2026")).json()["savedTitle"] is None
    assert asyncio.run(request(app, "DELETE", "/api/memoir/2026/title", json={})).status_code == 204


def test_memoir_title_is_not_returned_for_another_user(app):
    with Session(app.state.engine) as session:
        other = User(email="memoir-title-other@example.test", password_hash="!disabled")
        session.add(other)
        session.flush()
        session.add(MemoirTitle(user_id=other.id, year=2026, title="Private title"))
        other_id = other.id
        session.commit()

    loaded = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert loaded.status_code == 200
    assert loaded.json()["savedTitle"] is None
    deleted = asyncio.run(request(app, "DELETE", "/api/memoir/2026/title", json={}))
    assert deleted.status_code == 204
    with Session(app.state.engine) as session:
        assert session.query(MemoirTitle).filter_by(user_id=other_id, year=2026).one().title == "Private title"


def test_memoir_only_exposes_verified_images():
    from unittest.mock import Mock
    from app.models import JournalImage

    entry = JournalEntry(id=uuid4(), user_id=uuid4(), content="Test page", category="study",
                         journal_date=date(2026, 1, 3), created_at=datetime.now(timezone.utc))
    storage = Mock()

    def check(expected):
        arc = _build_chapters([entry], storage)[0]["arcs"][0]
        assert arc["imageUrl"] == arc["sideStories"][0]["imageUrl"] == expected

    check(None)
    image_id = uuid4()
    key = f"pixel-art/{entry.id}/{image_id}.png"
    entry.image = JournalImage(id=image_id, entry_id=entry.id, image_url=key, file_format="png")
    storage.exists.return_value = False
    check(None)
    storage.exists.return_value = True
    check(f"/api/entries/{entry.id}/pixel-art/content")
    entry.image.image_url = f"pixel-art/{uuid4()}/{image_id}.png"
    check(None)
