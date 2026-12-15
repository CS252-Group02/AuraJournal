# Database setup and migrations

AuraJournal uses PostgreSQL 14+ and Alembic. For local development, create `.venv` and install `src/backend/requirements.txt` manually before running `npm start`; the launcher checks the environment and applies migrations before starting the app. Alembic reads the repository-root `.env`; an exported `DATABASE_URL` takes precedence. Manual Alembic commands below run from `src/backend` with `.venv`'s Python.

The current head is **0013**. The history below lists the schema changes. See [authentication](../authentication.md) for account setup and the [Week 9 recovery procedure](week-09-data-security.md#d08-migration-seed-va-khoi-phuc) for an empty-target recovery drill.

## Fresh database

Use an empty app database configured in `.env`, then run:

```sh
python -m alembic upgrade head
python -m alembic current
```

The current revision should be marked `(head)`. Return to the repository root and run `npm start`; it applies the upgrade before launching either app. The database must be reachable and configured in `.env`.

## Verify a backup and restore

Create a separate empty target database on the source server. Leave its default
`public` schema in place. Keep the target offline and pause schema changes on
the source. With a populated disposable `TEST_DATABASE_URL`, run from
`src/backend` using a private output directory outside the checkout.

```sh
python -m scripts.verify_database_recovery \
  --source-env TEST_DATABASE_URL \
  --target-database aurajournal_restore_verify \
  --output-dir "$HOME/aurajournal-private-backups"
```

The utility takes a consistent snapshot and writes a custom PostgreSQL archive.
If the target schema exists, it restores the schema's contents without replaying
`CREATE SCHEMA`. Otherwise the archive creates the schema. Both paths run in one
restore transaction. The utility refuses an occupied target and leaves a
successful restore in place. Use another empty database for a subsequent drill.

Check for `"verified": true` in the generated `.verification.json`. The comparison
covers revision, table counts and row checksums, columns, defaults, constraints
and indexes. Protect the archive like the source data. Recover private image
files and database roles separately.

For automated regression tests, set `RECOVERY_TEST_ADMIN_URL` only on a
disposable cluster where the test role can create databases. With
`TEST_DATABASE_URL` set and matching `pg_dump` and `pg_restore` on PATH, run
`python -m pytest -q tests/test_database_recovery.py`. The two real archive tests
create and remove their own randomly named databases. They skip without the
explicit admin URL. The application runtime role needs no extra privileges.

## Version history

```text
<base> → 0001 → 0002 → 0003 → 0004 → 0005 → 0006 → 0007 → 0008 → 0009 → 0010 → 0011 → 0012 → 0013 (head)
```

- `0001_legacy_entries.py`: the initial journal table with integer IDs, content, and creation time.
- `0002_journal_schema.py`: converts entry IDs to UUIDs, adds required user ownership and update timestamps, and creates users, mood records, and journal images. It also seeds the development user.
- `0003_auth_sessions.py`: adds revocable sessions, login throttling, and normalized-email enforcement.
- `0004_ai_summary.py`: adds the saved summary, reflection question, and generation timestamp to each entry.
- `0005_journal_date.py` adds a required journal day, backfills existing rows using UTC+7 and supplies a database default for new entries.
- `0006_weekly_reflections.py` stores one summary and two questions per owner and seven-day start date. Deleting the owner cascades to their reflections. Downgrading this revision removes saved reflections.
- `0007_journal_browse_index.py` replaces the single-column journal owner index with `(user_id, journal_date, created_at, id)`, supporting date range filters and stable browsing order. Downgrade restores the earlier index.
- `0008_security_limits.py` adds shared request budgets and email/IP login indexes.
- `0009_reflection_source_dates.py` adds nullable source dates to historical weekly reflections.
- `0010_pixel_art_jobs.py` adds journal content versions and durable pixel jobs; it does not queue historical entries. Each entry/version pair is unique, with bounded attempts and constrained statuses.
- `0011_reflection_chat.py` adds owner-scoped conversations and messages, with unique roles per turn/revision.
- `0012_reflection_chat_journals.py` adds journal-access consent/version fields and citation links that cascade when a source entry or message is deleted.

An empty database runs the complete chain with `python -m alembic upgrade head`. To inspect it, run `python -m alembic history`.

## Week 10 journal metadata (D01 and D02)

Revision 0013 adds two nullable text fields to `journal_entries`. An existing row
such as `(content="Exam tomorrow", category=NULL, title=NULL)` retains its ID,
owner, dates and content. Display its category as **Uncategorized**. A new row
can store `(content="Reviewed algebra", category="study", title="Exam prep")`.
The five stored keys are `personal`, `study`, `work`, `habits` and `other`;
display them as Personal, Study, Work, Habits and Other. Clearing a category
stores NULL. The optional title is user-written. Downgrading to 0012 drops
both fields and their values while retaining the original entries.

Backend integration (B01/B02) should take the owner from the authenticated
session. Omit the category filter to include all entries. Use the filter key
`uncategorized` to select only NULL entries. Invalid keys raise ValueError.
Keyword matching retains literal case-insensitive content search. Dates are
inclusive. Counts include all six buckets (zero for missing categories) and
cover the full filtered result before pagination.

```python
filters = dict(category="study", keyword="algebra", start=date(2026, 12, 1))
page = search_entries(session, user.id, **filters, limit=20, offset=0)
counts = category_counts(session, user.id, **filters)
```

For sidebar totals across categories, omit `category` in the counts call.
Counts use one owner-scoped GROUP BY without loading journal bodies into
Python. The owner/date index can narrow the candidates; category and substring
matches can still require scanning that owner's entries. No new index in 0013.

From `src/backend` with the project's disposable `TEST_DATABASE_URL` set,
run `python -m pytest -q tests/test_journal_metadata.py tests/test_category_queries.py tests/test_database.py`.

## Existing database

For an existing tracked database, back up its data before running the updated application. `npm start` applies `python -m alembic upgrade head` automatically. Confirm `python -m alembic current` shows the revision marked `(head)`. Re-running at head preserves existing dates.

A database already recorded at `0001` only needs `python -m alembic upgrade head`, after a backup.

### Original journal table without migration tracking

Stop the backend and back up the database before upgrading. With the default local settings:

```sh
pg_dump -h localhost -U aurajournal -d aurajournal -Fc -f aurajournal-backup.dump
```

Adjust connection settings to match `.env`. Store the backup securely outside version control, and verify a restore into a separate scratch database before migrating important data.

Connect using `psql -h localhost -U aurajournal -d aurajournal` and inspect:

```sql
\d journal_entries
\dt
SELECT count(*) FROM journal_entries;
```

Only use the stamp below if the database has the original schema: an auto-incrementing integer primary key `id`, non-null `content varchar(5000)`, and non-null `created_at timestamp with time zone DEFAULT now()`. The `users`, `mood_records`, and `journal_images` tables must not already exist, and no other tables should reference entry IDs. The database must not have an applied Alembic revision.

From `src/backend`, run:

```sh
python -m alembic stamp 0001
python -m alembic upgrade head
python -m alembic current
```

Stamping only records that the initial schema already exists; it does not create or verify tables. Do not stamp directly to `head` to bypass an incompatible schema.

The upgrade preserves entry content and creation times, generates new UUIDs, initializes `updated_at` from `created_at`, and assigns existing entries to the development user. Original numeric IDs are not retained. Migration `0002` refuses a downgrade because it cannot recover those IDs; restore a pre-migration backup to return to the initial schema.

Local `npm start` applies migrations automatically. Production deployments should run migrations as a reviewed, explicit deployment step.

## Journal dates and timestamps

The MVP uses `Asia/Bangkok` (UTC+7) for journal days. `journal_date` is a required PostgreSQL `DATE` describing the day an entry belongs to. `created_at` and `updated_at` remain timezone-aware timestamps describing when the record was created and changed.

Revision `0005` first adds a nullable column, fills it from `(created_at AT TIME ZONE 'Asia/Bangkok')::date`, then applies `NOT NULL` and the default `(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date`. The old schema recorded no separate journal day, so the backfill assumes the local creation day. New ORM and direct SQL inserts that omit the date receive the current UTC+7 transaction date, regardless of the database session's timezone. Historical/test inserts should set `journal_date` explicitly.

Creation timestamps stay unchanged when the journal date is edited. ORM updates refresh `updated_at`; direct SQL must set it explicitly. This migration does not add a timestamp trigger. HTTP creation now accepts an optional `journal_date` alongside `content`; PATCH accepts content, date, or both. Entry responses expose the calendar date without timezone conversion. See [journal management](../journal-management.md) for B03 validation and the remaining frontend/weekly integration work.

After the model change, run migration `0005` before restarting the backend. To verify the local database in `psql`:

```sql
SELECT id, journal_date, created_at, updated_at
FROM journal_entries
ORDER BY created_at;

SELECT count(*) AS missing_journal_dates
FROM journal_entries
WHERE journal_date IS NULL;
```

The missing-date count should be zero. `python -m alembic upgrade head` can be run again to verify it is a no-op. Schema changes and backfill run in the existing PostgreSQL transaction, and Alembic records the revision after a successful upgrade.

On the disposable test database, run `python -m pytest tests/test_journal_date.py tests/test_database.py -q` with `TEST_DATABASE_URL` configured. These tests cover fresh installation, legacy data, the UTC+7 midnight boundary, session-independent defaults, required dates, ORM timestamps, repeated upgrades, and downgrade/re-upgrade.

Downgrading to `0004` drops `journal_date` and loses dates selected by users. Re-upgrading derives dates from `created_at` again. Use a backup to recover selected dates, and keep downgrade exercises on disposable data.

## Schema and code organization

- `app/config.py`: database URL, frontend origin, and temporary development owner.
- `app/database.py`: PostgreSQL engine and request-scoped sessions.
- `app/models/base.py`: declarative base and shared timestamp columns.
- `app/models/`: one file per table, with ORM relationships. Its `__init__.py` imports and exports the models so SQLAlchemy and Alembic discover all tables.
- `app/schemas/entries.py`: request and response validation; entry responses expose UUID strings and timestamps.
- `app/routers/`: create/list journal endpoints. `app/main.py` composes the app.
- `migrations/versions/`: the initial schema and subsequent changes, linked by revision IDs. New schema changes add migration files rather than replacing applied revisions.

Users have many entries. Each entry may have zero or one mood record and zero or one image; unique foreign keys enforce these limits. PostgreSQL cascades deletions from user to entry to mood/image. Creation timestamps default in PostgreSQL; SQLAlchemy initializes and updates `updated_at` on ORM writes. Raw SQL updates must explicitly set `updated_at = now()`.

UUIDs are generated by SQLAlchemy for new ORM records. Direct SQL inserts must supply IDs, for example with `gen_random_uuid()`. There is no assumed numeric range for valence or arousal yet. Database content uses `text`, while the current journal API continues accepting 1–5000 characters and rejects blank content.

## Future migrations

From `src/backend`:

```sh
python -m alembic revision --autogenerate -m "describe schema change"
```

Review the generated operations and data conversion carefully before running `python -m alembic upgrade head`. Commit migration files with their corresponding model changes. Keep already-shared/applied migrations unchanged and add a new revision for each subsequent change. Back up data before schema changes.

See [development users](../development-users.md) for the temporary owner and additional test users.

## Security update

Migration `0008_security_limits.py` follows `0007` and adds shared request budgets and independent login indexes. New registrations require 15–128 characters; existing passwords remain valid for login. See [security rollout](../security-hardening.md) for independent account/IP limits, AI quotas, database roles, and deployment requirements.
