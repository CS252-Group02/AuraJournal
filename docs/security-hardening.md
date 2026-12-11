# Backend and database security rollout

The [Data and security architecture overview](data-and-security-overview.md)
consolidates the current data model, user flows, implemented controls and defense
questions. This guide retains the detailed deployment/role-provisioning procedure.

This change addresses the local assessment of main at `6318dfd`. Code changes are
on `security/backend-database-hardening`. Applying this branch is not equivalent
to changing a machine's PostgreSQL authentication rules: follow the operator steps
below. No production deployment or live database role changes happen automatically.

## Implemented behavior

| Area | Behavior |
| --- | --- |
| Login | Sixty total requests per IP/minute before verification (including valid logins). Five failed attempts per normalized email and thirty per client IP in 15 minutes, independently. PostgreSQL transaction locks serialize both identities across workers. Rotating either identity does not reset the other budget. |
| Registration | Five attempts per IP per 15-minute window, before password hashing. Invalid submissions and duplicate registrations consume budget. |
| New passwords | 15–128 Unicode characters, a local common-password denylist, and rejection of single-character repetition. Passwords are not trimmed or transformed before hashing. |
| Existing passwords | Login retains its existing 8–128 character contract. Successful login upgrades outdated Argon2 parameters. No forced password reset is performed. |
| AI | Shared account/IP budgets cover titles, summaries, weekly generation, journal Q&A, reflection chat and recorded uploads. Ten attempts per account/minute, 100 per account/24-hour window, thirty per IP/minute. Title and summary additionally share a one-active-request guard. Provider failures consume budget. See the current operations checklist below for exceptions. |
| Provider | Default Groq SDK timeout is 20 seconds with zero SDK retries. Reflection chat, audio and pixel-art operations have their own bounds, listed below. SDK I/O timeouts apply to individual I/O phases. |
| Request bodies | Maximum 65,536 bytes before JSON parsing, including chunked bodies. Oversized requests return 413. A production proxy must additionally enforce body/read timeouts and connection limits. |
| Proxy handling | `npm start` passes `--no-proxy-headers`, preventing a direct client from selecting its IP through forwarding headers. |
| Responses | Existing `no-store`, plus `nosniff` and `no-referrer`; production adds HSTS. |
| Production startup | Requires HTTPS frontend origin, Secure cookies, explicit non-default database credentials, verified database TLS, a non-owner runtime role without role memberships, elevated privileges, or schema/database CREATE, and rejection of an intentionally incorrect database password. |

Rate-limit responses return 429 and `Retry-After`. Budgets are stored in PostgreSQL,
not per-process memory, and survive backend restarts. Each budget has a window
starting on its first request; it is not a sliding window. At a window boundary a
client may use two adjacent budgets quickly. Production ingress should also apply
coarse request/connection limits. Login limits can temporarily block a legitimate
user under a targeted attack; recovery/email verification remain future work.

Account registration still returns 409 for an existing email and signs a newly
created account in immediately. This preserves the product contract and **does
not eliminate account enumeration**. A generic email-verification registration
flow needs a mail provider and separate product work. The small local password
list is defense in depth, not a comprehensive breach-password database.

## Code and schema changes

- `app/limits.py`: shared registration and AI budgets and independent client IP extraction.
- `app/routers/auth.py`: independent email/IP login limits and Argon2 rehashing.
- `app/passwords.py`, `common-passwords.txt`: policy for new credentials.
- `app/request_limits.py`: bounded ASGI request-body handling.
- `app/deployment.py`: production settings and database posture checks.
- `app/models/auth.py`: `RateLimitBucket` and additional failed-login indexes.
- `migrations/versions/0008_security_limits.py`: additive migration after `0007`.
- `scripts/database-runtime-role.sql`: explicit, transactional operator provisioning.
- `scripts/audit-database.py`: read-only privilege/TLS and wrong-password audit.
- Registration UI now explains the 15–128 character policy. Login remains compatible.

`0008` adds `rate_limit_buckets(key varchar(64) primary key, attempts integer,
expires_at timestamptz)`, a positive-attempt constraint, an expiry index, and indexes
on `login_attempts(email, created_at)` and `(ip, created_at)`. Keys are SHA-256
identifiers; they are not reversible encryption or protection against guessing
low-entropy identifiers. Existing journal, image, mood, and account data is unchanged.
Expired budget rows are cleaned on budget requests. Failed-login records still use
the existing 15-minute cleanup. Sessions retain their existing seven-day expiry.
No journal dates, weekly reflections, image storage, or calendar features are added.

## 1. Upgrade with a backup

Stop application writers before role/schema changes. Use a dedicated backup folder
outside Git with permissions limited to its owner. For example, in a private shell:

```sh
umask 077
pg_dump -W -h localhost -U aurajournal -d aurajournal -Fc -f /your/private/path/aurajournal-before-security.dump
pg_restore --list /your/private/path/aurajournal-before-security.dump
```

Stop if the dump fails. The archive listing is not a restore test: restore into a
separate scratch database and verify row counts/relationships before an important
upgrade. Encrypt retained/off-device backups using your organization's backup or
key-management system, restrict access, define retention, and test recovery. Do not
put backup files, passwords, `.env`, or database URLs with passwords in Git or logs.

With the project Python environment active, from the repository root:

```sh
python -m alembic -c src/backend/alembic.ini upgrade head
python -m alembic -c src/backend/alembic.ini current
python -m alembic -c src/backend/alembic.ini heads
```

The applied revision should match the repository head (`0010` at the time of
this update). Alembic uses `MIGRATION_DATABASE_URL` when nonempty,
otherwise `DATABASE_URL` for development compatibility. Keep migration credentials
out of the deployed API environment: supply them only to the migration job/shell.

## 2. Separate runtime and migration roles

After migration, connect as a PostgreSQL administrator **to this dedicated app
database** and run:

```sh
psql -X -v ON_ERROR_STOP=1 -h localhost -U YOUR_ADMIN -d aurajournal -f scripts/database-runtime-role.sql
```

The script creates `aurajournal_owner` and `aurajournal_runtime`, transfers the
app database/schema/tables to the owner, revokes PUBLIC database/schema access,
and grants runtime CONNECT, schema USAGE, and only SELECT/INSERT/UPDATE/DELETE
on the eight application tables. Runtime cannot alter/drop tables, create schemas,
or access Alembic metadata. Existing elevated role definitions or runtime role
memberships are rejected. No default password is assigned. Because PUBLIC grants
are revoked, this script is for a dedicated AuraJournal database, not a shared
multi-application database. Review any pre-existing explicit grants separately.

In the same administrator session, set unique credentials interactively:

```sql
SET password_encryption = 'scram-sha-256';
\password aurajournal_owner
\password aurajournal_runtime
```

Configure the API's `DATABASE_URL` with runtime credentials. Supply the owner URL
only as `MIGRATION_DATABASE_URL` during migrations. Future new tables require
explicit grants; the script intentionally avoids granting runtime blanket access
to every future table. Re-run the role script to restore its current grants if
needed. UUID tables need no sequence privileges. Retire or rotate old application
credentials after confirming no other project relies on that role.

## 3. Remove PostgreSQL trust authentication safely

The audit found `trust` for sockets and loopback on this developer's PostgreSQL
cluster. This is a **server configuration change**, outside an Alembic migration.

1. Identify configuration with `SHOW hba_file;` in an administrator session.
2. Preserve a backup and a working administrator session/access route.
3. Set SCRAM passwords for every role whose password login you need, including
   the administrator if used over TCP, before editing authentication rules.
4. Replace applicable `trust` entries; PostgreSQL uses the first matching rule.
   Merely appending stricter entries after a matching `trust` entry does nothing.

Example for a dedicated password-authenticated local cluster (review other apps
and replication needs first):

```text
local  all          all                      scram-sha-256
host   all          all  127.0.0.1/32         scram-sha-256
host   all          all  ::1/128              scram-sha-256
local  replication  all                      scram-sha-256
host   replication  all  127.0.0.1/32         scram-sha-256
host   replication  all  ::1/128              scram-sha-256
```

An OS-authenticated `peer` rule with a deliberate mapping can be used for an
administrative Unix socket instead. Do not enable remote listening just to make
this work. Remote production database access should use restricted networks and
`hostssl` SCRAM rules, with certificates verified by the client.

5. Inspect `pg_hba_file_rules` for parsing errors; reload with
   `SELECT pg_reload_conf();`. Test in a **new connection** before closing the
   retained administrator session. Existing connections keep their authentication.
6. Verify correct credentials succeed and wrong/missing credentials fail. Run
   `python scripts/audit-database.py` using the configured runtime connection.
   A network failure is reported as inconclusive/failing, never as a password pass.

The audit exits 1 for any production posture failure, including disabled database
TLS on local development. It prints booleans only, not credentials or journal data.
Production startup uses the same wrong-password check, which produces one expected
failed database login per backend worker startup. Certificate/peer-only database
authentication is not supported by this production password-enforcement policy.

## 4. Production environment and proxy

Set `APP_ENV=production`, `AUTH_COOKIE_SECURE=true`, and an exact HTTPS
`FRONTEND_ORIGIN` with no trailing slash/path. The runtime database URL must use
`sslmode=verify-full` and a trusted CA (for example `sslrootcert` supplied securely).
Never commit the real URL or certificates containing private keys. The startup
checks require both actual TLS and restricted privileges; setting flags alone
cannot satisfy them. `APP_ENV=development` is the default for local HTTP only.

`npm start` is a development launcher with reload. Use the following command from
the repository root to start the production backend behind local TLS termination.

```sh
python -m uvicorn --app-dir src/backend app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

IP limits then see the direct peer. If forwarding the original client IP is required, launch Uvicorn
with `--proxy-headers --forwarded-allow-ips=EXACT_PROXY_IP`, bind/firewall the API
so only that proxy reaches it, and configure the proxy to **overwrite**, not trust,
client-supplied `X-Forwarded-For` and `X-Forwarded-Proto`. Never use `*`. Configure
TLS, request-body/read timeouts, connection limits, and frontend CSP at the proxy.

## Validation and rollback

Run the backend suite with `TEST_DATABASE_URL` pointing to a dedicated disposable
test database, then `npm run test:frontend`, `npm run build`, and `git diff --check`.
Database fixtures create and remove isolated schemas; do not use production.
Provider calls are mocked in tests. A separate optional test accepts
`SECURITY_ADMIN_DATABASE_URL` for a disposable PostgreSQL cluster:

```sh
# From src/backend, after setting the explicit test/admin URLs securely:
python -m pytest tests
python -m pytest tests/test_database_roles.py
```

The admin test creates a uniquely named scratch database, checks repeatable role
provisioning, allows runtime DML, rejects runtime DDL/migration-table changes,
checks owner DDL, rolls back temporary roles and drops its scratch database. It
skips if either deployment role already exists to avoid touching real roles.

If rolling back code, stop the upgraded API first. Revision `0008` can be downgraded
to `0004`; doing so discards request budgets and resets those limits. Database role
and HBA changes are separate operator changes and are not undone by Alembic. Keep
the secure roles/authentication unless a reviewed recovery procedure requires a
change. Never automatically restore broad privileges or `trust` on rollback.

## Remaining work

Email-verification registration and recovery, comprehensive compromised-password
screening, revoke-all sessions/idle expiry, RLS, journal pagination, summary/edit
concurrency control, audit event retention, and application-level journal encryption
are separate follow-ups. This branch does not certify the whole deployment or
perform live third-party AI/load/penetration testing.

## Validation of this branch

Local validation: 209 backend tests passed, including the optional administrator
role-provisioning test on a disposable database; four frontend API tests passed;
the Vite production build and whitespace checks passed. AI responses were mocked.
No live AI requests, load tests, or browser UI verification were performed.

## Integration with main (November 16)

Main migrations 0005 (journal date), 0006 (weekly reflections), and 0007
(browsing index) are retained. Security budgets now use revision **0008**,
following 0007; the former security-only 0005 file has been removed. This
upgrade path is tested from main at 0007, preserving journal content. If you
already applied the old security-only 0005 to a database, do not stamp or
upgrade blindly: its version identifier collides with main and requires a
reviewed reconciliation or restore first.

The role script includes weekly_reflections. WebSocket transport limits and
authentication from main are preserved. HTTP body limits do not apply to
WebSocket frames. New image/weekly/transcription features retain their main
controls. Shared quota coverage has since expanded. The current operations checklist
below describes the integrated behavior.

Integrated validation: full backend suite 562 passed, one optional admin test
skipped; separate admin/security run 19 passed; new 0007-to-0008 preservation
test passed. Frontend 91 passed and production build passed.


## Current AI operations checklist

The following describes the integrated application. Earlier validation counts in
this document describe their original changes.

| Operation | Budget and timeout behavior |
| --- | --- |
| Titles and summaries | Shared AI budgets above, plus one active title/summary request per account across workers. Groq SDK timeout 20 seconds, zero SDK retries. |
| Weekly generation and journal Q&A | Shared AI budgets when generation is needed. Cached results and requests with no usable sources can return before consuming a provider budget. Default Groq SDK timeout 20 seconds. |
| Reflection chat | Shared AI budgets for a new turn. Provider work has a checked 30-second turn deadline and an SDK timeout of at most 10 seconds per attempt. Recoverable steps can retry once, using the configured fallback model when available. The turn deadline is checked around synchronous calls. In-flight synchronous I/O can continue until its SDK timeout completes. |
| Recorded audio upload | Shared AI budgets before upload validation. Upload deadline 30 seconds, recognition deadline 60 seconds. Deepgram HTTP timeouts use connect 8, read 45, write 10 and pool 5 seconds. No automatic provider retry. |
| Live audio | Existing per-connection limits apply, including five-minute recordings, 10 MiB audio, 1 MiB chunks and 64 messages/second. Shared account/day AI budgets do not cover this WebSocket route. Connection opening is bounded to 8 seconds by the app, sends to 10 seconds and finish to 12 seconds. |
| Pixel-art jobs | Separate budgets default to ten attempts/account/minute, twenty/account/day and 200 globally/day. Daily limits are configurable. Extraction uses Groq with a 30-second SDK timeout. Unsubmitted transient extraction can retry once after 60 seconds. PixelLab uses a 120-second read timeout and checks elapsed time between response chunks. Submitted image jobs are never automatically resubmitted. |

Budgets count application attempts. One chat turn can make several provider calls
under one local budget charge. Rejected attempts increment their applicable counters. Windows begin
on first use and survive application restarts. The title/summary concurrency guard
does not serialize every AI feature. IP budgets use the direct peer unless the
trusted proxy configuration described above supplies the original client address.
Teammates behind the same observed IP share its allowance.

1. Check the HTTP status and `Retry-After` first. Local quota and title/summary
   concurrency rejections return 429. Reflection chat forwards a safe provider
   rate-limit delay as 429. Other Groq routes retain their generic provider 503
   response. Recorded transcription returns provider throttling as 429 with a
   five-second retry hint. That hint does not guarantee provider recovery.
2. Search application warnings for `Request budget rejected` or `AI concurrency
   rejected` to distinguish local limits. `AI provider failure` supplies a fixed
   provider, operation, category, numeric status when available and elapsed milliseconds.
   `Reflection recovery` supplies the step, attempt and retry decision.
3. For `configuration`, verify the deployed secret and provider account permissions
   privately. For `rate_limited`, wait before retrying and check provider account
   quotas. For `timeout` or `unavailable`, check provider availability and network
   access. For `invalid_response`, inspect the affected operation and regression
   tests using fictional inputs.
4. Search `Transcription failure` for upload/stream transport and a fixed reason.
   Upload/recognition outer deadlines use `deadline`. Stream authentication and
   database failures have their own categories. Browser disconnects cancel work
   through the existing cleanup path.
5. Search `Pixel-art job failure` for the committed state, safe reason, attempt and
   whether extraction is queued again. An `uncertain` state requires checking the
   existing image/job status before any manual recovery. It can represent a
   completed billable submission whose acknowledgement was lost.

These warnings omit prompts, journal contents, transcripts, generated responses,
credentials, account/IP identifiers, provider bodies and exception tracebacks.
Use normal application warning collection. Keep HTTP/SDK debug body logging off
when handling real journals. The signals describe failure categories and recovery decisions.

Run focused checks from `src/backend` with `TEST_DATABASE_URL` set privately to a
dedicated disposable PostgreSQL database. Fixtures create and remove isolated
schemas. Provider calls are mocked and external HTTP is blocked by the test suite.

```sh
python -m pytest tests/test_ai_observability.py tests/test_ai_title_service.py tests/test_reflection_provider_recovery.py tests/test_transcription_upload.py tests/test_transcriptions_api.py tests/test_pixel_jobs.py tests/test_security.py -q
```
