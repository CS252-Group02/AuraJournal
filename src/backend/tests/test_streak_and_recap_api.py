import asyncio
import json
from datetime import date, datetime, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from sqlalchemy.orm import Session
from sqlalchemy import select, text

from app.models import AnnualRecapPersona, JournalEntry, JournalImage, User
from app.schemas.recap import AnnualRecapPersonaRequest, GeneratedWriterPersona
from app.services.recap_annual import category_distribution
from app.services.recap_persona import (
    RecapPersonaGenerator,
    WRITER_PERSONA_PROMPT_VERSION,
    writer_persona_cache_signature,
)
from test_api import app, request  # noqa: F401 - shared authenticated fixture


def test_recap_category_distribution_uses_real_categories_and_largest_remainder():
    entries = [JournalEntry(category=category) for category in ("personal", "study", "work", "habits", "other", None)]
    categories, percentages, signature, dominant, _, _ = category_distribution(entries)
    assert [item["id"] for item in categories] == ["personal", "study", "work", "habits", "other", "uncategorized"]
    assert sum(item["percent"] for item in categories) == 100
    assert percentages["uncategorized"] == 16
    assert signature.startswith("personal:17|study:17|work:17")
    assert dominant == "personal"


def test_persona_request_and_generated_text_are_strict():
    assert AnnualRecapPersonaRequest(year=2026, ai_consent=True).force_refresh is False
    with pytest.raises(Exception):
        AnnualRecapPersonaRequest(year=2026, ai_consent=1)
    with pytest.raises(Exception):
        AnnualRecapPersonaRequest(year=2026, ai_consent=True, extra_field=True)
    with pytest.raises(Exception):
        GeneratedWriterPersona(title="**writer**", description="A patient writer with a steady rhythm.")
    with pytest.raises(Exception):
        GeneratedWriterPersona(title="The Patient Writer", description="Too short.")


def test_persona_prompt_uses_only_aggregate_input_and_allows_longer_output():
    captured = {}
    description = "Your pages return to ideas with patient curiosity. Study appears as a steady thread through the year, alongside other parts of life that find their place on the page. The rhythm leaves room for questions, discoveries, and quiet progress."

    class FakeCompletions:
        def create(self, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps({
                "title": "The Patient Inquirer", "description": description,
            })))])

    client = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
    result = RecapPersonaGenerator(client=client).generate(2026, {"study": 100})

    assert result.description == description
    assert len(result.description) > 120
    assert json.loads(captured["messages"][-1]["content"]) == {
        "year": 2026, "category_percentages": {"study": 100},
    }
    assert "40–55 words" in captured["messages"][0]["content"]
    assert "kind of person and writer" in captured["messages"][0]["content"]
    assert "their journaling patterns suggest" in captured["messages"][0]["content"]
    assert "Do not invent events" in captured["messages"][0]["content"]
    assert writer_persona_cache_signature("categories") == f"categories:writer-v{WRITER_PERSONA_PROMPT_VERSION}"


def test_persona_consent_and_cache_avoid_groq(app):
    denied = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": False}))
    assert denied.status_code == 409

    with Session(app.state.engine) as session:
        session.add(JournalEntry(user_id=app.user_id, content="private text", category="study", journal_date=date(2026, 2, 1)))
        session.commit()
        _, _, signature, _, _, _ = category_distribution(list(session.query(JournalEntry).filter_by(user_id=app.user_id)))
        session.add(AnnualRecapPersona(user_id=app.user_id, year=2026,
                                      distribution_signature=writer_persona_cache_signature(signature),
                                      title="The Study Writer",
                                      description="Your pages return to ideas with patient curiosity. Across the year, study appears as a steady thread, with room for every other part of life to find its place on the page.",
                                      source="groq"))
        session.commit()

    class NoCall:
        def generate(self, *args):
            raise AssertionError("cache hit called Groq")

    app.state.recap_persona_generator = NoCall()
    response = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
    assert response.status_code == 200
    assert response.json()["cached"] is True
    assert response.json()["source"] == "groq"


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
    assert sum(item["percent"] for item in data["categories"]) == 100
    assert sum(item["percent"] for item in data["dayRhythm"]) == 100
    assert data["dayRhythm"] == [
        {"label": "Dawn", "percent": 0, "isPrimary": False},
        {"label": "Midday", "percent": 0, "isPrimary": False},
        {"label": "Dusk", "percent": 0, "isPrimary": False},
        {"label": "Night", "percent": 100, "isPrimary": True},
    ]
    assert data["writerPersona"]["source"] == "fallback"
    assert data["writerPersona"]["cached"] is False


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
    assert [item["id"] for item in data["categories"]] == ["personal", "study", "work", "habits", "other"]
    assert all(item["count"] == 0 and item["percent"] == 0 for item in data["categories"])
    assert data["dayRhythm"] == [
        {"label": "Dawn", "percent": 0, "isPrimary": False},
        {"label": "Midday", "percent": 0, "isPrimary": False},
        {"label": "Dusk", "percent": 0, "isPrimary": False},
        {"label": "Night", "percent": 0, "isPrimary": False},
    ]
    assert data["writerPersona"] == {
        "title": "The Blank Page",
        "description": "Your writing rhythm will appear after your first page.",
        "dominantCategory": None,
        "source": "fallback",
        "cached": False,
    }


@pytest.mark.parametrize("created_at,expected", [
    (datetime(2026, 1, 1, 0, 30, tzinfo=timezone.utc), "Dawn"),
    (datetime(2026, 1, 1, 20, 0, tzinfo=timezone.utc), "Night"),
])
def test_annual_recap_rhythm_uses_shifted_local_hour(app, created_at, expected):
    with Session(app.state.engine) as session:
        entry = JournalEntry(user_id=app.user_id, content="time", category="study", journal_date=date(2026, 1, 1), created_at=created_at)
        session.add(entry)
        session.commit()
    data = asyncio.run(request(app, "GET", "/api/recap/annual?year=2026&tz_offset_minutes=420")).json()
    rhythm = {item["label"]: item["percent"] for item in data["dayRhythm"]}
    assert rhythm[expected] == 100
    assert rhythm["Night" if expected == "Dawn" else "Dawn"] == 0
    assert sum(rhythm.values()) == 100


def test_persona_post_sends_only_aggregates_and_caches(app):
    with Session(app.state.engine) as session:
        session.add(JournalEntry(user_id=app.user_id, content="secret journal prose", title="Private title", category="study", journal_date=date(2026, 2, 1)))
        session.commit()

    class FakeGroq:
        calls = []
        def generate(self, year, category_percentages):
            self.calls.append((year, category_percentages))
            return {"title": "The Study Writer", "description": "Your pages return to ideas with patience and curiosity. Study appears as a steady thread through the year, alongside other parts of life that find their place on the page. The rhythm leaves room for questions, discoveries, and quiet progress."}

    generator = FakeGroq()
    app.state.recap_persona_generator = generator
    post = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
    assert post.status_code == 200 and post.json()["source"] == "groq"
    assert generator.calls == [(2026, {"personal": 0, "study": 100, "work": 0, "habits": 0, "other": 0, "uncategorized": 0})]
    cached_post = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
    assert cached_post.json()["cached"] is True
    assert len(generator.calls) == 1
    get = asyncio.run(request(app, "GET", "/api/recap/annual?year=2026"))
    assert get.json()["writerPersona"]["source"] == "groq"
    assert get.json()["writerPersona"]["cached"] is True


@pytest.mark.parametrize("mode", ["failure", "invalid", "missing"])
def test_persona_fallback_is_deterministic_and_preserves_cache(app, mode):
    with Session(app.state.engine) as session:
        entry = JournalEntry(user_id=app.user_id, content="words", category="work", journal_date=date(2026, 3, 1))
        session.add(entry)
        session.flush()
        _, _, signature, _, _, _ = category_distribution([entry])
        row = AnnualRecapPersona(user_id=app.user_id, year=2026, distribution_signature=signature, title="Cached Work Writer", description="Cached description.", source="groq")
        session.add(row)
        session.commit()
    class Broken:
        def generate(self, *args):
            if mode == "failure": raise RuntimeError("offline")
            return {"title": "bad", "description": "bad"}
    app.state.recap_persona_generator = None if mode == "missing" else Broken()
    response = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True, "force_refresh": True}))
    assert response.status_code == 200
    assert response.json()["source"] == "fallback" and response.json()["cached"] is False
    with Session(app.state.engine) as session:
        persisted = session.scalar(select(AnnualRecapPersona).where(AnnualRecapPersona.user_id == app.user_id, AnnualRecapPersona.year == 2026))
        assert persisted.title == "Cached Work Writer"
        assert persisted.source == "groq"


def test_empty_year_persona_does_not_call_generator_or_consume_budget(app, monkeypatch):
    class NoCall:
        def generate(self, *args):
            raise AssertionError("empty year called Groq")
    app.state.recap_persona_generator = NoCall()
    import app.routers.recap as recap_router
    monkeypatch.setattr(recap_router, "consume_ai_budget", lambda *args: (_ for _ in ()).throw(AssertionError("empty year consumed budget")))
    response = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2024, "ai_consent": True}))
    assert response.status_code == 200
    assert response.json() == {"title": "The Blank Page", "description": "Your writing rhythm will appear after your first page.", "dominantCategory": None, "source": "fallback", "cached": False}


def test_persona_busy_advisory_lock_returns_retry_after(app):
    with Session(app.state.engine) as session:
        session.add(JournalEntry(user_id=app.user_id, content="words", category="study", journal_date=date(2026, 4, 1)))
        session.commit()
    lock_key = f"recap-persona:{app.user_id}:2026"
    with app.state.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as lock_conn:
        lock_conn.execute(text("SELECT pg_advisory_lock(hashtextextended(:key, 0))"), {"key": lock_key})
        app.state.recap_persona_generator = object()
        response = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
        assert response.status_code == 429
        assert response.headers["retry-after"] == "5"
        lock_conn.execute(text("SELECT pg_advisory_unlock(hashtextextended(:key, 0))"), {"key": lock_key})


def test_persona_category_change_invalidates_cached_signature(app):
    with Session(app.state.engine) as session:
        entry = JournalEntry(user_id=app.user_id, content="words", category="study", journal_date=date(2026, 5, 1))
        session.add(entry)
        session.flush()
        _, _, signature, _, _, _ = category_distribution([entry])
        session.add(AnnualRecapPersona(user_id=app.user_id, year=2026, distribution_signature=signature, title="Old cached writer", description="Old cached description.", source="groq"))
        entry.category = "work"
        session.commit()
    get = asyncio.run(request(app, "GET", "/api/recap/annual?year=2026"))
    assert get.json()["writerPersona"]["source"] == "fallback"
    class FakeGroq:
        def generate(self, year, category_percentages):
            assert category_percentages["work"] == 100
            return {"title": "The Work Writer", "description": "Your pages return to projects with a steady hand. The year’s writing rhythm suggests room for deliberate progress and small discoveries, while the page remains open to whatever else deserves attention. Each entry adds another quiet mark to that evolving pattern."}
    app.state.recap_persona_generator = FakeGroq()
    post = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
    assert post.json()["source"] == "groq"


def test_persona_prompt_revision_refreshes_legacy_cache_once(app):
    with Session(app.state.engine) as session:
        entry = JournalEntry(user_id=app.user_id, content="private entry", category="study", journal_date=date(2026, 6, 1))
        session.add(entry)
        session.flush()
        _, _, signature, _, _, _ = category_distribution([entry])
        session.add(AnnualRecapPersona(
            user_id=app.user_id,
            year=2026,
            distribution_signature=f"{signature}:writer-v{WRITER_PERSONA_PROMPT_VERSION - 1}",
            title="Old Study Writer",
            description="An older portrait from the short prompt.",
            source="groq",
        ))
        session.commit()

    class FakeGroq:
        calls = 0

        def generate(self, year, category_percentages):
            self.calls += 1
            return {
                "title": "The Patient Inquirer",
                "description": "Your pages return to ideas with patient curiosity. Study appears as a steady thread through the year, alongside other parts of life that find their place on the page. The rhythm leaves room for questions, discoveries, and quiet progress.",
            }

    generator = FakeGroq()
    app.state.recap_persona_generator = generator
    get = asyncio.run(request(app, "GET", "/api/recap/annual?year=2026"))
    assert get.json()["writerPersona"]["source"] == "fallback"

    first = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
    second = asyncio.run(request(app, "POST", "/api/recap/annual/persona", json={"year": 2026, "ai_consent": True}))
    assert first.json()["source"] == "groq" and first.json()["cached"] is False
    assert second.json()["source"] == "groq" and second.json()["cached"] is True
    assert generator.calls == 1
