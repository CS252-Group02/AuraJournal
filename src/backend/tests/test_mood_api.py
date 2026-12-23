"""Tests for AI mood analysis, mood_records persistence, isolation, and /api/mood/today."""
from datetime import date
import json
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select

from app.main import create_app
from app.models import JournalEntry, MoodRecord
from app.schemas.mood import MoodAnalyzeResponse
from app.services import (
    AIInvalidResponseError,
    AIServiceNotConfiguredError,
    EmptyJournalError,
)
from app.services.ai_mood import JournalMoodAnalyzer
from conftest import migrate
from test_api import application_for  # noqa: F401
from test_auth import HEADERS, register


class FakeGroqClient:
    def __init__(self, payload: str | Exception):
        self.payload = payload
        self.calls = 0

    @property
    def chat(self):
        client = self

        class Completions:
            def create(self, **kwargs):
                client.calls += 1
                if isinstance(client.payload, Exception):
                    raise client.payload
                return SimpleNamespace(
                    choices=[SimpleNamespace(message=SimpleNamespace(content=client.payload))]
                )

        return SimpleNamespace(completions=Completions())


class StubMoodAnalyzer:
    def __init__(self, result):
        self.result = result
        self.calls = 0

    def analyze(self, content: str):
        self.calls += 1
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def test_mood_analyzer_parses_valid_json_response():
    fake = FakeGroqClient(json.dumps({"mood_level": 5, "valence": 0.9, "arousal": 0.85}))
    analyzer = JournalMoodAnalyzer(client=fake)
    result = analyzer.analyze("Today was amazing and I felt deeply proud of finishing!")
    assert result == MoodAnalyzeResponse(mood_level=5, valence=0.9, arousal=0.85)
    assert fake.calls == 1


@pytest.mark.parametrize(
    "bad_payload",
    [
        "not json",
        json.dumps({"mood_level": 0, "valence": -0.5, "arousal": 0.3}),
        json.dumps({"mood_level": 6, "valence": 0.5, "arousal": 0.3}),
        json.dumps({"mood_level": 3, "valence": 2.0, "arousal": 0.3}),
        json.dumps({"mood_level": 3, "valence": 0.0, "arousal": 0.4, "extra": True}),
    ],
)
def test_mood_analyzer_rejects_invalid_model_output(bad_payload):
    analyzer = JournalMoodAnalyzer(client=FakeGroqClient(bad_payload))
    with pytest.raises(AIInvalidResponseError):
        analyzer.analyze("A normal journal entry.")


def test_mood_analyzer_rejects_empty_text():
    analyzer = JournalMoodAnalyzer(client=FakeGroqClient("{}"))
    with pytest.raises(EmptyJournalError):
        analyzer.analyze("   ")


def test_ai_analyze_mood_endpoint_auth_and_csrf(migrated_engine):
    application = application_for(migrated_engine)
    application.state.journal_mood_analyzer = StubMoodAnalyzer(
        MoodAnalyzeResponse(mood_level=4, valence=0.5, arousal=0.6)
    )
    with TestClient(application, headers=HEADERS) as client:
        # Unauthenticated requests fail
        assert client.post("/api/ai/analyze-mood", json={"content": "Good day"}).status_code == 401
        register(client, "mood-user@example.com")
        # Invalid origin / CSRF rejected
        assert client.post(
            "/api/ai/analyze-mood",
            json={"content": "Good day"},
            headers={"Origin": "https://evil.invalid"},
        ).status_code == 403
        # Valid request succeeds with no-store
        resp = client.post("/api/ai/analyze-mood", json={"content": "I feel warm and grateful."})
        assert resp.status_code == 200
        assert resp.headers["cache-control"] == "no-store"
        assert resp.json() == {"mood_level": 4, "valence": 0.5, "arousal": 0.6}
        # Empty content returns 422
        assert client.post("/api/ai/analyze-mood", json={"content": "   "}).status_code == 422


def test_entry_mood_persistence_today_rollover_and_isolation(migrated_engine):
    application = application_for(migrated_engine)
    analyzer = StubMoodAnalyzer(MoodAnalyzeResponse(mood_level=1, valence=-0.85, arousal=0.25))
    application.state.journal_mood_analyzer = analyzer

    with TestClient(application, headers=HEADERS) as alice, TestClient(application, headers=HEADERS) as bob:
        register(alice, "alice-mood@example.com")
        register(bob, "bob-mood@example.com")

        # Day 1 entry #1 -> mood level 1 (sad)
        e1 = alice.post(
            "/api/entries",
            json={"content": "Today was very painful and heavy.", "journal_date": "2026-10-10"},
        )
        assert e1.status_code == 201
        e1_id = e1.json()["id"]

        m1 = alice.post(f"/api/entries/{e1_id}/mood", json={"analyze": True, "fallback_mood_level": 2})
        assert m1.status_code == 200
        assert m1.json()["mood_level"] == 1
        assert m1.json()["source"] == "ai"

        # Today mood reflects entry #1
        today = alice.get("/api/mood/today?date=2026-10-10")
        assert today.status_code == 200
        assert today.json() == {
            "journal_date": "2026-10-10",
            "entry_id": e1_id,
            "mood_level": 1,
            "source": "ai",
        }

        # Another user cannot read or overwrite Alice's mood
        assert bob.get(f"/api/entries/{e1_id}/mood").status_code == 404
        assert bob.post(f"/api/entries/{e1_id}/mood", json={"analyze": False, "mood_level": 5}).status_code == 404
        bob_today = bob.get("/api/mood/today?date=2026-10-10")
        assert bob_today.status_code == 200
        assert bob_today.json()["mood_level"] is None

        # Day 1 entry #2 -> mood level 5 (happy) replaces today's mood
        application.state.journal_mood_analyzer = StubMoodAnalyzer(
            MoodAnalyzeResponse(mood_level=5, valence=0.9, arousal=0.85)
        )
        e2 = alice.post(
            "/api/entries",
            json={"content": "By evening everything turned joyful!", "journal_date": "2026-10-10"},
        )
        assert e2.status_code == 201
        e2_id = e2.json()["id"]
        m2 = alice.post(f"/api/entries/{e2_id}/mood", json={"analyze": True, "fallback_mood_level": 4})
        assert m2.status_code == 200 and m2.json()["mood_level"] == 5

        today_after = alice.get("/api/mood/today?date=2026-10-10")
        assert today_after.json()["entry_id"] == e2_id
        assert today_after.json()["mood_level"] == 5

        # Next day (no entries) resets to null
        next_day = alice.get("/api/mood/today?date=2026-10-11")
        assert next_day.status_code == 200
        assert next_day.json() == {
            "journal_date": "2026-10-11",
            "entry_id": None,
            "mood_level": None,
            "source": None,
        }

        # Fallback when AI is unconfigured
        application.state.journal_mood_analyzer = StubMoodAnalyzer(AIServiceNotConfiguredError("missing key"))
        m2_fallback = alice.post(
            f"/api/entries/{e2_id}/mood",
            json={"analyze": True, "fallback_mood_level": 4},
        )
        assert m2_fallback.status_code == 200
        assert m2_fallback.json()["mood_level"] == 4
        assert m2_fallback.json()["source"] == "local"

        # Date-only edit preserves mood_record
        patch_date = alice.patch(f"/api/entries/{e2_id}", json={"journal_date": "2026-10-12"})
        assert patch_date.status_code == 200
        assert alice.get(f"/api/entries/{e2_id}/mood").json()["mood_level"] == 4

        # Content edit invalidates stale mood_record
        patch_content = alice.patch(f"/api/entries/{e2_id}", json={"content": "Completely different day now."})
        assert patch_content.status_code == 200
        assert alice.get(f"/api/entries/{e2_id}/mood").json()["mood_level"] is None


def test_migration_0018_downgrade_and_reupgrade(isolated_engine):
    migrate(isolated_engine, "head")
    migrate(isolated_engine, "0017", downgrade=True)
    migrate(isolated_engine, "head")
    with isolated_engine.connect() as conn:
        cols = {
            row[0]
            for row in conn.exec_driver_sql(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema = current_schema() AND table_name = 'mood_records'"
            )
        }
    assert {"mood_level", "source", "valence", "arousal"}.issubset(cols)
