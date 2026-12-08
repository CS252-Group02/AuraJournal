from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import DEVELOPMENT_USER_ID
from app.models import JournalEntry
from app.models.journal_entry import PRIMARY_CATEGORIES
from conftest import migrate


def test_metadata_upgrade_reload_and_downgrade(isolated_engine):
    engine = isolated_engine
    migrate(engine, "0012")
    entry_id = uuid4()
    with engine.begin() as c:
        c.execute(text("INSERT INTO journal_entries (id,user_id,content,journal_date) "
                       "VALUES (:id,:owner,'Original','2024-02-29')"),
                  {"id": entry_id, "owner": DEVELOPMENT_USER_ID})
    migrate(engine)
    with Session(engine) as s:
        legacy = s.get(JournalEntry, entry_id)
        assert (legacy.category, legacy.title, legacy.content, legacy.journal_date) == (
            None, None, "Original", date(2024, 2, 29))
        for category in PRIMARY_CATEGORIES:
            s.add(JournalEntry(user_id=DEVELOPMENT_USER_ID, content="Notes",
                               category=category, title="My notebook"))
        s.commit()
    with Session(engine) as s:
        assert set(s.execute(text("SELECT category,title FROM journal_entries WHERE category IS NOT NULL"))) == {
            (category, "My notebook") for category in PRIMARY_CATEGORIES}
        with pytest.raises(IntegrityError):
            s.execute(text("UPDATE journal_entries SET category='unknown' WHERE id=:id"), {"id": entry_id})
    migrate(engine, "0012", downgrade=True)
    with engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM journal_entries")) == 6
        assert c.execute(text("SELECT content,journal_date FROM journal_entries WHERE id=:id"),
                         {"id": entry_id}).one() == ("Original", date(2024, 2, 29))
