from datetime import date, timedelta
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from app.config import DEVELOPMENT_USER_ID
from app.models import JournalEntry, User
from app.services.journal_history import category_counts, search_entries


def test_owner_category_filters_counts_and_pagination(migrated_engine):
    day = date(2024, 2, 29)
    owner, other = DEVELOPMENT_USER_ID, uuid4()
    with Session(migrated_engine) as s:
        s.add(User(id=other, email="other@example.test", password_hash="!disabled"))
        s.flush()
        def add(user, category, offset=0, content="100%_done"):
            row = JournalEntry(user_id=user, category=category, content=content,
                               journal_date=day + timedelta(days=offset))
            s.add(row)
            s.flush()
            return row.id
        own = [add(owner, "work"), add(owner, "work", 1)]
        legacy = add(owner, None)
        add(owner, "study", content="100xxdone")
        add(owner, "work", -1)
        add(other, "work")
        add(other, None)
        filters = dict(keyword="100%_", start=day, end=day + timedelta(days=1))
        counts = category_counts(s, owner, **filters)
        assert counts == dict(personal=0, study=0, work=2, habits=0, other=0, uncategorized=1)
        assert category_counts(s, other, **filters)["work"] == 1
        assert sum(category_counts(s, owner, category="work", **filters).values()) == 2
        for offset, identifier in enumerate(own):
            rows = search_entries(s, owner, **filters, category="work", sort="oldest", limit=1, offset=offset)
            assert [row.id for row in rows] == [identifier]
        assert [r.id for r in search_entries(s, owner, category="uncategorized", **filters)] == [legacy]
        assert all(n == 0 for n in category_counts(s, owner, keyword="missing").values())
        assert search_entries(s, owner, category="habits") == []
        for query in (search_entries, category_counts):
            with pytest.raises(ValueError, match="category"):
                query(s, owner, category="unknown")
