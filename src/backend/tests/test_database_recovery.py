import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url

from scripts.setup_data import setup
from scripts.verify_database_recovery import canonical_check, manifest, recovery_drill


@pytest.mark.parametrize('table,constraint,literal', [
    ('pixel_art_jobs', 'ck_pixel_art_jobs_status', 'pending'),
    ('reflection_chat_messages', 'ck_reflection_chat_message_role_outcome', 'reflection'),
])
def test_check_ddl_round_trip_matches_but_changed_allowed_value_does_not(
    migrated_engine, table, constraint, literal,
):
    with migrated_engine.begin() as connection:
        schema = connection.scalar(text('SELECT current_schema()'))
        before = manifest(connection, schema)
        definition = connection.scalar(text('''
            SELECT pg_get_constraintdef(oid) FROM pg_constraint
            WHERE conrelid = CAST(:table AS regclass) AND conname = :name
        '''), {'table': table, 'name': constraint})
        # pg_dump writes this definition; pg_restore parses it again.
        connection.execute(text(f'ALTER TABLE {table} DROP CONSTRAINT {constraint}'))
        connection.execute(text(f'ALTER TABLE {table} ADD CONSTRAINT {constraint} {definition}'))
        assert manifest(connection, schema) == before
        changed = definition.replace(f"'{literal}'", "'different_allowed_value'")
        assert changed != definition
        connection.execute(text(f'ALTER TABLE {table} DROP CONSTRAINT {constraint}'))
        connection.execute(text(f'ALTER TABLE {table} ADD CONSTRAINT {constraint} {changed}'))
        assert manifest(connection, schema)['tables'][table]['checks'] != before['tables'][table]['checks']


def test_check_normalization_preserves_quoted_text_and_unrelated_casts():
    array = "ARRAY['pending'::character varying, 'ready'::character varying]::text[]"
    assert canonical_check(array) == (
        "ARRAY['pending'::character varying::text, 'ready'::character varying::text]"
    )
    for expression in (
        "content = '" + array.replace("'", "''") + "'",
        '"' + array + '" IS NOT NULL',
        "ARRAY['pending'::character varying(3)]::text[]",
        'attempts >= 0 AND attempts <= 2',
    ):
        assert canonical_check(expression) == expression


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
