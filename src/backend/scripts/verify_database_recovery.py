"""D08: snapshot backup, restore into an EMPTY separate DB, verify schema/data.

No target database is dropped, cleaned or overwritten. Keep both databases
offline for schema changes during this drill. Private archive contents are
never printed; protect the output directory like the source database.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from uuid import uuid4

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url


def canonical_check(sqltext):
    """Normalize the literal varchar-array cast rewritten by pg_dump/restore.

    Only PostgreSQL's explicit ARRAY of lowercase status literals is handled.
    Preserve all literals, operators and other casts, and skip quoted SQL text.
    """
    if '\\' in sqltext:
        return sqltext
    literal = r"'[a-z_]+'::character varying"
    tokens = re.compile(
        rf"(?P<array>ARRAY\[{literal}(?:, {literal})*\])::text\[\]"
        r"|'(?:[^']|'')*'|\"(?:[^\"]|\"\")*\""
    )

    def normalize(match):
        array = match.group('array')
        if array is None:
            return match.group(0)
        return array.replace('::character varying', '::character varying::text')

    return tokens.sub(normalize, sqltext)


def require_empty_target(connection):
    occupied = connection.scalar(text("""
        SELECT EXISTS (
            SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
              AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'
            UNION ALL
            SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        ) OR EXISTS (SELECT 1 FROM pg_extension WHERE extname != 'plpgsql')
    """))
    if occupied:
        raise ValueError('Restore target is not empty; nothing was changed.')


def manifest(connection, schema='public'):
    """Compare ordered row hashes and schema contracts without disclosing rows."""
    quote = connection.dialect.identifier_preparer.quote
    connection.execute(text("SELECT set_config('search_path', :schema, true)"), {'schema': quote(schema)})
    inspector = inspect(connection)
    tables = {}
    connection.execute(text("SET LOCAL TIME ZONE 'UTC'"))
    connection.execute(text("SET LOCAL DateStyle = 'ISO, YMD'"))
    for table in sorted(inspector.get_table_names(schema=schema)):
        digest, count = hashlib.sha256(), 0
        statement = text(f'SELECT to_jsonb(t)::text FROM {quote(schema)}.{quote(table)} t '
                         'ORDER BY to_jsonb(t)::text COLLATE "C"')
        with connection.execute(statement.execution_options(stream_results=True)) as rows:
            for (row,) in rows:
                encoded = row.encode('utf-8')
                digest.update(len(encoded).to_bytes(8, 'big'))
                digest.update(encoded)
                count += 1
        # Cast SQLAlchemy type objects to a portable textual description.
        columns = [{**column, 'type': str(column['type'])}
                   for column in inspector.get_columns(table, schema=schema)]
        tables[table] = {
            'rows': count, 'sha256': digest.hexdigest(), 'columns': columns,
            'primary_key': inspector.get_pk_constraint(table, schema=schema),
            'foreign_keys': inspector.get_foreign_keys(table, schema=schema),
            'unique': inspector.get_unique_constraints(table, schema=schema),
            'checks': [{**check, 'sqltext': canonical_check(check['sqltext'])}
                       for check in inspector.get_check_constraints(table, schema=schema)],
            'indexes': inspector.get_indexes(table, schema=schema),
        }
    revision = connection.execute(text(
        f'SELECT version_num FROM {quote(schema)}.alembic_version ORDER BY version_num'
    )).scalars().all()
    return {'revisions': revision, 'tables': tables}


def pg_environment(url):
    """Credentials stay out of command arguments, URLs and tool output."""
    env = {key: value for key, value in os.environ.items() if not key.startswith('PG')}
    env.update(PGHOST=url.host or 'localhost', PGPORT=str(url.port or 5432),
               PGUSER=url.username or '', PGPASSWORD=url.password or '',
               PGDATABASE=url.database, PGCONNECT_TIMEOUT='10')
    for key in ('sslmode', 'sslrootcert', 'sslcert', 'sslkey'):
        if key in url.query:
            env['PG' + key.upper()] = url.query[key]
    return env


def run_pg(program, arguments, url, pg_bin=None):
    executable = str(Path(pg_bin) / program) if pg_bin else shutil.which(program)
    if not executable:
        raise ValueError(f'{program} was not found; supply --pg-bin.')
    try:
        result = subprocess.run([executable, *arguments], env=pg_environment(url),
                                capture_output=True, timeout=300, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise RuntimeError(f'{program} could not finish; check tools and connection.') from None
    if result.returncode:
        # pg_restore can include journal rows in errors. Never echo stderr.
        raise RuntimeError(f'{program} failed; check PostgreSQL versions, permissions and available disk space.')
    return result.stdout


def recovery_drill(source_url, target_url, output_dir, *, pg_bin=None, schema='public'):
    source, target = make_url(source_url), make_url(target_url)
    if not source.drivername.startswith('postgresql') or not target.drivername.startswith('postgresql'):
        raise ValueError('Both connections must use PostgreSQL.')
    if not source.database or not target.database or source.database == target.database:
        raise ValueError('Use a separate, explicitly named restore database.')
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    archive = output_dir / ('aurajournal-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
                            + '-' + uuid4().hex[:8] + '.dump')
    source_engine, target_engine = create_engine(source), create_engine(target)
    try:
        with target_engine.connect() as target_connection:
            # Serialize drills on this target. The target must also be kept
            # away from application traffic; this lock is not an app lock.
            if not target_connection.scalar(text('SELECT pg_try_advisory_lock(252, 908)')):
                raise ValueError('Another recovery drill is using this target.')
            try:
                require_empty_target(target_connection)
                target_connection.commit()
                with source_engine.connect().execution_options(isolation_level='REPEATABLE READ') as connection:
                    with connection.begin():
                        connection.execute(text('SET TRANSACTION READ ONLY'))
                        snapshot = connection.scalar(text('SELECT pg_export_snapshot()'))
                        before = manifest(connection, schema)
                        run_pg('pg_dump', ['--format=custom', '--no-owner', '--no-privileges',
                               '--schema=' + schema, '--snapshot=' + snapshot, '--file=' + str(archive)], source, pg_bin)
                # A schema-scoped dump can explicitly create public, which a
                # fresh target already has. Skip only that creation, never clean.
                with TemporaryDirectory() as directory:
                    listing = run_pg('pg_restore', ['--list', str(archive)], target, pg_bin)
                    toc = Path(directory) / 'restore.list'
                    existing_public = schema == 'public' and inspect(target_connection).has_schema('public')
                    toc.write_bytes(b''.join(
                        line for line in listing.splitlines(keepends=True)
                        if not (existing_public and re.match(rb'^\d+;\s+\d+\s+\d+\s+SCHEMA - public\s', line))
                    ))
                    run_pg('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error',
                           '--single-transaction', '--use-list=' + str(toc),
                           '--dbname=' + target.database, str(archive)], target, pg_bin)
                after = manifest(target_connection, schema)
                if before != after:
                    raise RuntimeError('Restored schema/data differ. Keep the target isolated for investigation.')
                result = {'verified': True, 'archive': str(archive), 'schema': schema,
                          'revisions': before['revisions'],
                          'table_rows': {name: data['rows'] for name, data in before['tables'].items()},
                          'checks': ['snapshot row counts', 'ordered SHA-256 row checksums',
                                     'columns/defaults', 'primary/foreign/unique/check constraints', 'indexes'],
                          'scope': 'Database schema only; media files and role grants require separate recovery.'}
                archive.with_suffix('.verification.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
                return result
            finally:
                target_connection.rollback()
                target_connection.execute(text('SELECT pg_advisory_unlock(252, 908)'))
    finally:
        source_engine.dispose()
        target_engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-env', default='DATABASE_URL')
    parser.add_argument('--target-database', required=True, help='Existing EMPTY database, same server/user as source.')
    parser.add_argument('--output-dir', required=True, type=Path)
    parser.add_argument('--pg-bin', type=Path)
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[3] / '.env')
    source = make_url(os.environ[args.source_env])
    result = recovery_drill(source, source.set(database=args.target_database), args.output_dir, pg_bin=args.pg_bin)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Connection exceptions can contain URLs. Emit only our explicit messages.
        if type(error) in (ValueError, RuntimeError):
            raise SystemExit(str(error)) from None
        raise SystemExit('Recovery could not complete; check database configuration. Details omitted.') from None
