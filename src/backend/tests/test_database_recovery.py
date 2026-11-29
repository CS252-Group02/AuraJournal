import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url

from scripts.setup_data import setup
from scripts.verify_database_recovery import manifest, recovery_drill


def test_setup_is_repeatable_and_manifest_detects_same_count_changes(isolated_engine):
    first = setup(isolated_engine)
    assert setup(isolated_engine) == first
    with isolated_engine.begin() as connection:
        schema = connection.scalar(text('SELECT current_schema()'))
        original = manifest(connection, schema)
        assert original['revisions'] == ['0012']
        assert original['tables']['journal_entries']['rows'] > 0
        # Counts alone cannot detect a corrupted/restored journal value.
        connection.execute(text("UPDATE journal_entries SET content = content || ' changed'"))
        modified = manifest(connection, schema)
        before, after = original['tables']['journal_entries'], modified['tables']['journal_entries']
        assert before['rows'] == after['rows']
        assert before['sha256'] != after['sha256']
        assert before['columns'] == after['columns']
        connection.execute(text('DROP INDEX ix_journal_entries_owner_date'))
        assert manifest(connection, schema)['tables']['journal_entries']['indexes'] != after['indexes']


def test_restore_refuses_source_database_without_writing_archive(database_url, tmp_path):
    with pytest.raises(ValueError, match='separate'):
        recovery_drill(database_url, database_url, tmp_path)
    assert list(tmp_path.iterdir()) == []


def test_restore_refuses_occupied_target_without_touching_source(migrated_engine, tmp_path):
    target = migrated_engine.url
    # No source connection is opened: the occupied target must be rejected first.
    source = make_url(target).set(database='does_not_exist_recovery_source')
    with pytest.raises(ValueError, match='not empty'):
        recovery_drill(source, target, tmp_path)
    with migrated_engine.connect() as connection:
        assert connection.scalar(text('SELECT version_num FROM alembic_version')) == '0012'
    assert list(tmp_path.iterdir()) == []
