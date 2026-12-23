import asyncio
from datetime import date, datetime, timedelta, timezone
import json
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import JournalEntry, MemoirChapterTitles, User
from app.services._groq import AIInvalidResponseError, EmptyJournalError
from app.services.memoir import _build_chapters, build_chapter_bundle
from app.services.memoir_chapter_titles import (
    ChapterDigest,
    GeneratedChapterTitles,
    MemoirChapterTitleGenerator,
    validate_chapter_titles_for_ids,
)
from test_ai_service import FakeCompletions, client_for
from test_api import app, request  # noqa: F401 - shared authenticated fixture


def _sample_digests():
    return [
        ChapterDigest(
            id="ch1",
            date_range="Jan 01 – Mar 15",
            dominant_category="study",
            dominant_mood="Steady",
            entry_count=14,
            keywords=["calculus", "library", "finals"],
            highlights=[
                {"date": "Jan 10", "title": "Late Library Notes", "excerpt": "Reviewed calculus proofs at the quiet corner desk."}
            ],
        ),
        ChapterDigest(
            id="ch2",
            date_range="Apr 02 – Jun 20",
            dominant_category="personal",
            dominant_mood="Hopeful",
            entry_count=16,
            keywords=["hanoi", "coffee", "family"],
            highlights=[
                {"date": "May 04", "title": "Cà phê sáng mưa", "excerpt": "Hôm nay uống cà phê sữa đá cùng gia đình."}
            ],
        ),
    ]


def test_generator_batches_all_chapters_and_preserves_multilingual_titles():
    provider = FakeCompletions(json.dumps({
        "chapters": [
            {"id": "ch1", "title": "Winter Proofs at the Library"},
            {"id": "ch2", "title": "Những Sáng Cà Phê Mưa"},
        ]
    }, ensure_ascii=False))
    generator = MemoirChapterTitleGenerator(client=client_for(provider))
    result = generator.generate(_sample_digests())

    assert len(provider.calls) == 1
    sent_payload = json.loads(provider.calls[0]["messages"][1]["content"])
    assert [chapter["id"] for chapter in sent_payload["chapters"]] == ["ch1", "ch2"]
    assert [item.title for item in result.chapters] == [
        "Winter Proofs at the Library",
        "Những Sáng Cà Phê Mưa",
    ]


@pytest.mark.parametrize("bad_title", [
    "**Bold Title**",
    '"Quoted Title"',
    "Chapter I: Winter Study",
    "Ch. 2 - Morning Coffee",
    "Chương 1: Mùa đông",
    "Line one\nLine two",
    "Bad\x00Title",
    "A" * 49,
    "X",
])
def test_generated_chapter_title_validation_rejects_formatting_and_prefixes(bad_title):
    with pytest.raises(ValidationError):
        GeneratedChapterTitles.model_validate({
            "chapters": [{"id": "ch1", "title": bad_title}]
        })


def test_generated_chapter_titles_rejects_duplicates_and_id_mismatches():
    with pytest.raises(ValidationError):
        GeneratedChapterTitles.model_validate({
            "chapters": [
                {"id": "ch1", "title": "Quiet Mornings"},
                {"id": "ch2", "title": "quiet mornings"},
            ]
        })
    with pytest.raises(AIInvalidResponseError):
        validate_chapter_titles_for_ids(
            {"chapters": [{"id": "ch1", "title": "Quiet Mornings"}]},
            ["ch1", "ch2"],
        )
    with pytest.raises(EmptyJournalError):
        MemoirChapterTitleGenerator(client=client_for(FakeCompletions("{}"))).generate([])


def test_fallback_chapter_names_are_grounded_and_distinct_for_same_category():
    entries = []
    # Two distinct topical eras, both in the "study" category, to ensure no "The Study Season II" duplication.
    for index in range(15):
        day = date(2026, 1, 1) + timedelta(days=index)
        entries.append(JournalEntry(
            id=uuid4(),
            user_id=uuid4(),
            title=None,
            content="Practicing robotics kinematics equations and debugging servo torque calibration in the lab.",
            category="study",
            journal_date=day,
            created_at=datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc),
        ))
    for index in range(15):
        day = date(2026, 5, 1) + timedelta(days=index)
        entries.append(JournalEntry(
            id=uuid4(),
            user_id=uuid4(),
            title=None,
            content="Reading watercolor botanical sketches and practicing perspective drawing in the garden.",
            category="study",
            journal_date=day,
            created_at=datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc),
        ))

    chapters = _build_chapters(entries)
    assert len(chapters) >= 2
    titles = [chapter["title"] for chapter in chapters]
    assert len({title.casefold() for title in titles}) == len(titles)
    assert all(not title.startswith("The Study Season") for title in titles)
    assert all(2 <= len(title) <= 48 for title in titles)


def test_chapter_titles_endpoint_requires_csrf_and_handles_empty_year(app, monkeypatch):
    denied = asyncio.run(request(
        app,
        "POST",
        "/api/memoir/2026/chapter-titles",
        json={},
        headers={"Origin": "http://localhost:5173"},
    ))
    assert denied.status_code == 403

    class NoCall:
        def generate(self, *args):
            raise AssertionError("empty year called Groq")

    app.state.memoir_chapter_title_generator = NoCall()
    import app.routers.memoir as memoir_router
    monkeypatch.setattr(
        memoir_router,
        "consume_ai_budget",
        lambda *args: (_ for _ in ()).throw(AssertionError("empty year consumed AI budget")),
    )
    empty = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={}))
    assert empty.status_code == 200
    assert empty.json() == {"titles": {}, "source": "fallback", "cached": False}


def test_chapter_titles_generate_cache_hydrate_get_and_invalidate_on_edit(app):
    with Session(app.state.engine) as session:
        for index in range(28):
            day = date(2026, 1, 1) + timedelta(days=index * 5)
            topic = "morning trail runs and stretching" if index < 14 else "thesis research and library drafts"
            session.add(JournalEntry(
                user_id=app.user_id,
                title=f"Page {index + 1}",
                content=f"Spent the day focused on {topic}.",
                category="habits" if index < 14 else "study",
                journal_date=day,
                created_at=datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=18),
            ))
        session.commit()

    # Initial GET returns fallback titles before AI generation runs.
    initial_get = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert initial_get.status_code == 200
    initial_data = initial_get.json()
    assert initial_data["chapterTitlesSource"] == "fallback"
    chapter_ids = [chapter["id"] for chapter in initial_data["chapters"]]
    assert len(chapter_ids) >= 2

    class FakeGenerator:
        def __init__(self):
            self.calls = []

        def generate(self, digests):
            self.calls.append(digests)
            suffix = "Refreshed" if len(self.calls) > 1 else "Woven"
            return {
                "chapters": [
                    {"id": digest.id, "title": f"Season {idx + 1} · {suffix}"}
                    for idx, digest in enumerate(digests)
                ]
            }

    generator = FakeGenerator()
    app.state.memoir_chapter_title_generator = generator

    first_post = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={}))
    assert first_post.status_code == 200
    first_body = first_post.json()
    assert first_body["source"] == "groq"
    assert first_body["cached"] is False
    assert list(first_body["titles"].keys()) == chapter_ids
    assert len(generator.calls) == 1

    # Second POST hits PostgreSQL cache and skips Groq.
    cached_post = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={}))
    assert cached_post.status_code == 200
    assert cached_post.json() == {"titles": first_body["titles"], "source": "groq", "cached": True}
    assert len(generator.calls) == 1

    # Subsequent GET serves the cached AI chapter titles directly.
    cached_get = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert cached_get.status_code == 200
    cached_get_data = cached_get.json()
    assert cached_get_data["chapterTitlesSource"] == "groq"
    assert {ch["id"]: ch["title"] for ch in cached_get_data["chapters"]} == first_body["titles"]

    # Editing an entry invalidates the cached signature.
    with Session(app.state.engine) as session:
        first_entry = session.scalars(
            select(JournalEntry).where(JournalEntry.user_id == app.user_id).order_by(JournalEntry.journal_date)
        ).first()
        first_entry.content = "Updated entry content about climbing mountains in autumn."
        first_entry.content_version += 1
        session.commit()

    stale_get = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert stale_get.status_code == 200
    assert stale_get.json()["chapterTitlesSource"] == "fallback"

    refreshed_post = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={}))
    assert refreshed_post.status_code == 200
    assert refreshed_post.json()["source"] == "groq"
    assert refreshed_post.json()["cached"] is False
    assert len(generator.calls) == 2


@pytest.mark.parametrize("mode", ["failure", "invalid", "missing"])
def test_chapter_titles_fallback_preserves_existing_cache(app, mode):
    with Session(app.state.engine) as session:
        entry = JournalEntry(
            user_id=app.user_id,
            title="Rainy Harbor Walk",
            content="Walked by the harbor as ferries came in.",
            category="personal",
            journal_date=date(2026, 3, 5),
            created_at=datetime(2026, 3, 5, 10, tzinfo=timezone.utc),
        )
        session.add(entry)
        session.flush()
        _, _, signature, _ = build_chapter_bundle([entry])
        session.add(MemoirChapterTitles(
            user_id=app.user_id,
            year=2026,
            chapters_signature=signature,
            titles_json={"ch1": "Cached Harbor Morning"},
            source="groq",
        ))
        session.commit()

    class Broken:
        def generate(self, *args):
            if mode == "failure":
                raise RuntimeError("offline")
            return {"chapters": [{"id": "ch1", "title": "**Invalid Markdown**"}]}

    app.state.memoir_chapter_title_generator = None if mode == "missing" else Broken()
    response = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={"force_refresh": True}))
    assert response.status_code == 200
    assert response.json()["source"] == "fallback"
    assert response.json()["cached"] is False

    with Session(app.state.engine) as session:
        persisted = session.scalar(select(MemoirChapterTitles).where(
            MemoirChapterTitles.user_id == app.user_id,
            MemoirChapterTitles.year == 2026,
        ))
        assert persisted.titles_json == {"ch1": "Cached Harbor Morning"}
        assert persisted.source == "groq"


def test_chapter_titles_advisory_lock_returns_retry_after(app):
    with Session(app.state.engine) as session:
        session.add(JournalEntry(
            user_id=app.user_id,
            title="Desk Notes",
            content="Quiet planning morning.",
            category="work",
            journal_date=date(2026, 4, 1),
        ))
        session.commit()

    lock_key = f"memoir-chapter-titles:{app.user_id}:2026"
    with app.state.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as lock_conn:
        lock_conn.execute(text("SELECT pg_advisory_lock(hashtextextended(:key, 0))"), {"key": lock_key})
        try:
            app.state.memoir_chapter_title_generator = object()
            response = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={}))
            assert response.status_code == 429
            assert response.headers["retry-after"] == "5"
        finally:
            lock_conn.execute(text("SELECT pg_advisory_unlock(hashtextextended(:key, 0))"), {"key": lock_key})


def test_chapter_titles_respect_session_revocation_and_user_isolation(app):
    with Session(app.state.engine) as session:
        other = User(email="memoir-chapters-other@example.test", password_hash="!disabled")
        session.add(other)
        session.flush()
        other_entry = JournalEntry(
            user_id=other.id,
            title="Other User Entry",
            content="Private note for another user.",
            category="personal",
            journal_date=date(2026, 2, 10),
        )
        own_entry = JournalEntry(
            user_id=app.user_id,
            title="My Quiet Morning",
            content="Made tea before sunrise.",
            category="personal",
            journal_date=date(2026, 2, 10),
        )
        session.add_all([other_entry, own_entry])
        session.flush()
        _, _, own_signature, _ = build_chapter_bundle([own_entry])
        session.add(MemoirChapterTitles(
            user_id=other.id,
            year=2026,
            chapters_signature=own_signature,
            titles_json={"ch1": "Foreign Secret Chapter"},
            source="groq",
        ))
        session.commit()

    # Other user's cached chapter titles must never leak into current user's memoir.
    loaded = asyncio.run(request(app, "GET", "/api/memoir/2026"))
    assert loaded.status_code == 200
    assert loaded.json()["chapterTitlesSource"] == "fallback"
    assert loaded.json()["chapters"][0]["title"] != "Foreign Secret Chapter"

    # Logging out mid-generation must prevent persisting chapter titles.
    class LogoutMidGeneration:
        def generate(self, digests):
            assert asyncio.run(request(app, "POST", "/api/auth/logout", json={})).status_code == 204
            return {"chapters": [{"id": digests[0].id, "title": "Should Not Persist"}]}

    app.state.memoir_chapter_title_generator = LogoutMidGeneration()
    revoked = asyncio.run(request(app, "POST", "/api/memoir/2026/chapter-titles", json={}))
    assert revoked.status_code == 401
    with Session(app.state.engine) as session:
        own_cache = session.scalar(select(MemoirChapterTitles).where(
            MemoirChapterTitles.user_id == app.user_id,
            MemoirChapterTitles.year == 2026,
        ))
        assert own_cache is None
