import json
import os
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from scripts.setup_data import setup
from scripts.verify_database_recovery import canonical_check, manifest, pg_environment, recovery_drill
from conftest import migrate


def test_pg_tools_use_the_same_socket_and_port_as_sqlalchemy():
    url = make_url('postgresql+psycopg:///sample?host=/tmp/pg-socket&port=57491')
    env = pg_environment(url)
    assert (env['PGHOST'], env['PGPORT'], env['PGDATABASE']) == ('/tmp/pg-socket', '57491', 'sample')


@pytest.fixture
def recovery_databases():
    """Create and remove only our own two databases on an opt-in scratch cluster."""
    url = os.environ.get('RECOVERY_TEST_ADMIN_URL')
    if not url:
        pytest.skip('Set RECOVERY_TEST_ADMIN_URL on a disposable cluster with CREATEDB')
    admin = create_engine(url, isolation_level='AUTOCOMMIT')
    created = []
    try:
        with admin.connect() as connection:
            for purpose in ('source', 'target'):
                name = f'recovery_{purpose}_{uuid4().hex}'
                connection.exec_driver_sql(f'CREATE DATABASE "{name}"')
                created.append(name)
        yield tuple(admin.url.set(database=name) for name in created)
    finally:
        with admin.connect() as connection:
            for name in reversed(created):
                connection.exec_driver_sql(f'DROP DATABASE "{name}"')
        admin.dispose()


@pytest.mark.parametrize('schema', ['public', 'recovery_sample'])
def test_real_archive_round_trip(recovery_databases, tmp_path, schema):
    source, target = recovery_databases
    engine = create_engine(source)
    try:
        setup(engine)
        with engine.begin() as connection:
            connection.execute(text("UPDATE journal_entries SET title='Test title', category='study'"))
            if schema != 'public':
                # Exercise archive-created namespaces as well as the default existing one.
                connection.exec_driver_sql('ALTER SCHEMA public RENAME TO recovery_sample')
            expected = manifest(connection, schema)
    finally:
        engine.dispose()

    result = recovery_drill(source, target, tmp_path, schema=schema)
    assert result['verified'] is True
    assert result['revisions'] == ['0017']
    assert result['table_rows']['journal_entries'] == 12
    archive = Path(result['archive'])
    assert archive.stat().st_size > 0
    assert json.loads(archive.with_suffix('.verification.json').read_text(encoding='utf-8')) == result

    restored = create_engine(target)
    try:
        with restored.connect() as connection:
            assert manifest(connection, schema) == expected
    finally:
        restored.dispose()

    with pytest.raises(ValueError, match='not empty'):
        recovery_drill(source, target, tmp_path, schema=schema)
    assert list(tmp_path.glob('*.dump')) == [archive]


@pytest.mark.parametrize('table,constraint,literal', [
    ('pixel_art_jobs', 'ck_pixel_art_jobs_status', 'pending'),
    ('reflection_chat_messages', 'ck_reflection_chat_message_role_outcome', 'reflection'),
])
def test_check_ddl_round_trip_matches_but_changed_allowed_value_does_not(
    isolated_engine, table, constraint, literal,
):
    migrate(isolated_engine)
    with isolated_engine.begin() as connection:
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
        assert original['revisions'] == ['0017']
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
        assert connection.scalar(text('SELECT version_num FROM alembic_version')) == '0017'
    assert list(tmp_path.iterdir()) == []
