import asyncio
from datetime import date

import pytest
from sqlalchemy.orm import Session

from app.models import JournalEntry
from test_api import app, application_for, request  # noqa: F401


DAY = "2026-11-09"
COUNTS = {"personal": 0, "study": 0, "work": 0, "habits": 0, "other": 0, "uncategorized": 0}


def call(app, method, path, **kwargs):
    return asyncio.run(request(app, method, path, **kwargs))


def create(app, content, *, day=DAY, **metadata):
    response = call(app, "POST", "/api/entries", json={"content": content, "journal_date": day, **metadata})
    assert response.status_code == 201
    return response.json()


def test_metadata_round_trip_and_clearing(app):
    app.state.journal_title_generator = None
    entry = create(app, "Read a chapter", title="  Sách mới  ", category="study")
    path = f"/api/entries/{entry['id']}"
    assert (entry["title"], entry["category"]) == ("Sách mới", "study")
    assert call(app, "GET", path).json() == entry
    assert call(app, "GET", "/api/entries").json() == [entry]
    assert call(app, "GET", "/api/entries/by-date", params={"date": DAY}).json() == [entry]

    response = call(app, "PATCH", path, json={"title": " Second chapter "})
    assert response.status_code == 200
    edited = response.json()
    assert (edited["title"], edited["category"]) == ("Second chapter", "study")
    assert edited["updated_at"] != entry["updated_at"]
    assert call(app, "PATCH", path, json={"title": " Second chapter "}).json() == edited

    response = call(app, "PATCH", path, json={"title": None, "category": None})
    assert response.status_code == 200
    cleared = response.json()
    assert cleared["title"] is cleared["category"] is None
    assert cleared["content"] == entry["content"]
    assert call(app, "GET", path).json() == cleared
    assert create(app, "A journal", title="  ")["title"] is None


@pytest.mark.parametrize("field,value", [
    ("category", "uncategorized"), ("category", "Study"), ("category", ""), ("category", []),
    ("title", "x" * 101), ("title", "two\nlines"), ("title", "hidden\x00control"), ("title", 100),
])
def test_invalid_metadata_cannot_create_or_partially_edit(app, field, value):
    entry = create(app, "Original", category="work", title="x" * 100)
    invalid = {"content": "Changed", field: value}
    for method, path in [("POST", "/api/entries"), ("PATCH", f"/api/entries/{entry['id']}")]:
        result = call(app, method, path, json=invalid)
        assert result.status_code == 422
        assert result.json()["detail"][0]["loc"] == ["body", field]
    assert call(app, "GET", "/api/entries").json() == [entry]


def test_filters_and_counts_across_two_accounts(app):
    other = application_for(app.state.engine)
    registered = call(other, "POST", "/api/auth/register", json={
        "email": "category-other@example.com", "password": "test-password-long",
    })
    assert registered.status_code == 201
    other.auth_cookies = dict(registered.cookies)
    assert call(other, "GET", "/api/entries/category-counts").json() == COUNTS

    # Creation order differs from journal-date order.
    later = create(app, "Library 100%", day="2026-11-10", category="study")
    earlier = create(app, "Library 100%", category="study")
    work = create(app, "Library 100%", category="work")
    off_topic = create(app, "Dentist", category="study", title="Library 100%")
    with Session(app.state.engine) as session:
        legacy = JournalEntry(user_id=app.user_id, content="Library 100%", journal_date=date.fromisoformat(DAY))
        session.add(legacy)
        session.commit()
        legacy_id = str(legacy.id)
    foreign = create(other, "Library 100%", category="study")

    def ids(**params):
        response = call(app, "GET", "/api/entries", params=params)
        assert response.status_code == 200
        return [row["id"] for row in response.json()]

    assert ids(category="study") == [later["id"], off_topic["id"], earlier["id"]]
    assert set(ids(q="library 100%")) == {later["id"], earlier["id"], work["id"], legacy_id}
    assert set(ids(start=DAY, end=DAY)) == {earlier["id"], work["id"], off_topic["id"], legacy_id}
    filters = {"q": "library 100%", "start": DAY, "end": "2026-11-10"}
    matches = {**filters, "category": "study"}
    assert ids(**matches, sort="newest", limit=1) == [later["id"]]
    assert ids(**matches, sort="newest", limit=1, offset=1) == [earlier["id"]]
    assert ids(**matches, sort="oldest") == [earlier["id"], later["id"]]
    assert ids(**filters, category="uncategorized") == [legacy_id]
    assert ids(category="habits") == []
    assert call(app, "GET", "/api/entries/by-date", params={"date": DAY, "category": "work"}).json() == [work]
    legacy_result = call(app, "GET", f"/api/entries/{legacy_id}").json()
    assert legacy_result["title"] is legacy_result["category"] is None
    assert call(other, "PATCH", f"/api/entries/{work['id']}", json={"category": "study"}).status_code == 404
    assert call(other, "GET", "/api/entries", params=matches).json() == [foreign]

    result = call(app, "GET", "/api/entries/category-counts", params=filters)
    assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
    assert result.json() == {**COUNTS, "study": 2, "work": 1, "uncategorized": 1}
    assert call(app, "GET", "/api/entries/category-counts").json() == {
        **COUNTS, "study": 3, "work": 1, "uncategorized": 1,
    }
    assert call(other, "GET", "/api/entries/category-counts", params=filters).json() == {**COUNTS, "study": 1}
    assert call(app, "GET", "/api/entries/category-counts", params={"q": "nothing"}).json() == COUNTS


@pytest.mark.parametrize("category", ["", "unknown", " Study "])
def test_invalid_category_query_returns_field_error(app, category):
    for path, params in [("/api/entries", {}), ("/api/entries/by-date", {"date": DAY})]:
        result = call(app, "GET", path, params={**params, "category": category})
        assert result.status_code == 422
        assert result.json()["detail"][0]["loc"] == ["query", "category"]


@pytest.mark.parametrize("params", [{"q": "\x00"}, {"start": "2026-11-10", "end": DAY}, {"end": "2026-2-1"}])
def test_invalid_count_filters_return_422(app, params):
    assert call(app, "GET", "/api/entries/category-counts", params=params).status_code == 422
