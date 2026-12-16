# Week 10 D03 and D04 verification

Local verification on 2026-12-15, based on main at 63f873f. Run the commands
from the repository root in PowerShell. Use the project virtual environment
and a disposable PostgreSQL database for the regular tests.

## D03 — upgrade, private browsing and recovery

The existing journal metadata tests exercise fresh setup, populated upgrade,
reload, downgrade, two independent accounts, category counts, search and
pagination. The missing evidence was an actual archive round trip at 0013.

```powershell
$env:WEEK10_PG_BIN = 'E:\Program Files\PostgreSQL\bin'
Push-Location src/backend
..\..\.venv\Scripts\python.exe -m pytest -q tests/test_week10_recovery.py
Pop-Location
```

Set WEEK10_PG_BIN to the installed PostgreSQL bin directory. The test skips
when the variable is absent. Run as a regular OS user with initdb, pg_ctl,
pg_dump and pg_restore installed. It starts a temporary password-protected
loopback cluster, creates a source and an empty target, and stops the cluster
on teardown. Pytest manages the temporary files, including the fictional
archive and verification JSON. This drill needs no application DB credentials.

On PostgreSQL 18.6 the first restore failed because the archive explicitly
created the existing public schema. The restore list now omits only this
creation when public already exists. The restored database passed the full
manifest comparison (revision, checksums, counts, columns, defaults,
constraints and indexes). A second attempt against the populated target was
rejected. Expected and observed journal rows were identical:

| Owner | Date | Content | Title | Category |
| --- | --- | --- | --- | --- |
| Alice | 2024-02-29 | Legacy (created at 0012) | NULL | NULL |
| Alice | 2026-12-01 | Library | Sách mới | study |
| Bob | 2026-12-01 | Library | Meeting | work |

The drill covers database recovery. Production backup scheduling, storage
encryption, server grants, separate image volumes and reapplying deletions
after a production restore require deployment evidence. Downgrading to 0012
drops title and category values. See [migrations](migrations.md).

## D04 — data lifecycle and deletion

| Data | Lifetime and access | Verification |
| --- | --- | --- |
| Browser recording | Microphone capture and playback Blob stay in the current recorder. Review and retry retain audio. Recorder reset releases tracks and revokes the object URL. The record flow resets on disposal. | Record, stop, review and reset. Check the playback control disappears. Test cancellation and late callbacks with the Node suites below. |
| Text drafts | The tab's sessionStorage keys include user and draft IDs. The store removes expired drafts on read after 24 hours without edits. Logout may preserve a draft for the same user. | Recording draft tests exercise separation, expiry and clearing. Expiry is lazy, not a scheduled wipe. |
| Upload and live audio | Authenticated WebM upload streams into request memory (10 MiB limit), then sends bytes to Deepgram. Live mode forwards bounded chunks. Disconnects and deadlines cancel tasks. Neither handler writes an audio file. | Simulated success and failure leave no journal or private media file. Tests check log redaction, session checks, cancellation and provider closure. |
| AI results | The backend uses owned journal sources. Entry summary fields are tied to content. Saved weekly reflections and chat text are independent snapshots. | Deleting a journal removes citation links, jobs, mood and image metadata. Saved chat text and weekly snapshots persist until chat/account or account deletion respectively. Account deletion clears linked records and sessions. |
| Private PNG and partial files | Backend checks the authenticated owner and storage key. File deletion follows commit. Failed file removal leaves no authenticated content route for a deleted entry. Reconciliation retries under the generation lock. | A stale .tmp sibling previously survived beside a valid PNG. The regression failed before the fix and passed afterwards. Active work remains locked, the PNG remains readable, recoverable job output stays available. |

Run the reconciliation command in the [operations guide](../data-and-security-overview.md)
hourly and after restarts against the matching database and image volume.
The test uses temporary storage. Deployment scheduling was not verified.

The browser's review/retry retention extends beyond successful transcription.
The Capstone wording calls for deletion after transcription. Confirm the
intended review window with Product and Frontend before release. Provider
retention and deletion require separate evidence from the provider settings.
The checks here use fakes, with no real journal sent to an AI service.
The backend export/delete API is covered. B03 and UI sign-off remain separate
release dependencies.

## Repeat the focused checks

For the local setup with an existing aurajournal_test database and the same
credentials as the app, run the following in the same PowerShell window.
The database tests use isolated schemas. The drill above has its own cluster.

```powershell
$env:TEST_DATABASE_URL = @'
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
url = make_url(dotenv_values('.env')['DATABASE_URL'])
assert url.host in ('localhost', '127.0.0.1') and url.database != 'aurajournal_test'
print(url.set(database='aurajournal_test').render_as_string(hide_password=False))
'@ | .\.venv\Scripts\python.exe -
Push-Location src/backend
..\..\.venv\Scripts\python.exe -m pytest -q tests/test_journal_metadata.py tests/test_category_queries.py tests/test_entry_metadata_api.py tests/test_database_recovery.py
..\..\.venv\Scripts\python.exe -m pytest -q tests/test_pixel_art_api.py tests/test_pixel_jobs.py tests/test_image_storage.py tests/test_week9_cleanup.py tests/test_account_data.py tests/test_week9_isolation.py tests/test_reflection_chat_journals.py
..\..\.venv\Scripts\python.exe -m pytest -q tests/test_transcription_upload_auth.py tests/test_transcription_upload.py tests/test_transcriptions_api.py tests/test_deepgram_recorded.py
Pop-Location
node --test tests/frontend-record.test.js tests/frontend-record-flow.test.js tests/frontend-record-journal.test.js
```

Observed across the focused runs, counting each case once: 1 real recovery
drill, 24 metadata/query/recovery checks, 100 media/account/chat checks,
104 audio checks and 79 frontend recording checks passed.
