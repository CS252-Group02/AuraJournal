# Journal creation and draft recovery

Today, the sidebar and the floating New Journal control open the same method
chooser. The preferred method from Settings comes first. Write opens the protected
`/journal/new` route; Record keeps the existing fullscreen `/record` workflow.
Existing detail, History, Dashboard, reflection, account and gallery URLs stay valid.

## Current API boundary

`EntryCreate`, `EntryUpdate` and `EntryResponse` currently support content and
`journal_date`, without persisted title or category. Extra write fields are
forbidden. The editor shows disabled title/category fields with an explicit
explanation. Its internal draft model preserves both strings, including supplied
initial values, but validation blocks a save containing unsupported metadata.
There is no invented category vocabulary, local metadata masquerading as server
data, or backend/schema/migration change.

Content is nonblank and at most 5,000 Unicode code points before trimming, matching
the Python contract. Pasted input is retained in full and validated, never silently
truncated. Dates are real `YYYY-MM-DD` calendar dates, years 0001–9999. The initial
date uses the browser's local day; the server receives it explicitly.

## Ownership and reuse

- `JournalEditor` renders controlled fields, validation, save feedback and actions.
- `useJournalDraft` owns the draft and synchronous device recovery writes.
- `journalDraftStorage` serializes only title, category, content, date, version,
  activity time and the unconfirmed-save marker.
- `journalValidation` defines the draft model, validation and supported payload.
- `journalServices` uses the existing cookie/CSRF/session-aware `api()` client.
  A no-cache identity preflight rejects a stale tab whose cookie account changed
  before it can send the displayed account’s writing.
- `useJournalSave` owns validation, the submission lock, request timeout, account
  cancellation and save outcome. It does not automatically retry POSTs.
- `JournalEditorPage` supplies the authenticated account and coordinates discard,
  navigation protection and the confirmed-save transition to `/journal/:id`.

Confirmed saves replace the editor history entry. Detail and later list screens
fetch fresh server data on mount; no competing cache or optimistic duplicate is
introduced. The existing detail view shows a save notice. If device cleanup fails,
it reports that the server save succeeded but the retained copy needs discarding.

`navigation.js` registers the POP dispatcher before BrowserRouter mounts; the
editor installs/removes its active callback through `useJournalNavigationGuard`.
This ordering is required: a route-level listener added later can run after the
router unmounts that route. Cancelled Back/Forward transitions restore the prior
history index without letting the router render the rejected destination. Link
and account departures use the existing shell guard. Reload, close and document
navigation use `beforeunload`. Recording retains its existing guards and engine.

## Device privacy and retention

Draft text uses **sessionStorage, never localStorage**. The key includes the
verified account ID and draft source. A draft survives refreshes and route changes
in this tab. Logout and session expiry intentionally retain it so the same account
can recover it after signing in again in this tab. A different account reads a
different key and mounts a new editor owner; late requests cannot update it.

The retention window is 24 hours from the last edit/save action. Expired drafts
are removed on their next read. Intentional discard and confirmed server saves
remove the active draft immediately when browser storage permits. Closing a tab
normally removes sessionStorage. Browser session restore may retain sessionStorage;
the 24-hour application expiry still applies on read. This is device recovery,
not encryption or a server backup. The editor explains this policy next to its
writing and save controls.

Each tab owns its own storage, so tabs cannot overwrite each other's drafts.
A browser's Duplicate Tab action may copy an initial sessionStorage snapshot;
the resulting copies are independent and deliberate saves from both tabs may
create separate journals. No audio, cookies, authentication tokens or unrelated
account data is written to this storage.

Denied storage, corrupt records and quota errors leave the current text in memory
and display a recovery warning. Copy the writing before leaving in that case.
Discard will not pretend to remove a device copy if removal fails. A successful
save with failed cleanup retains the pre-request unconfirmed marker, preventing
a silent second submission when the editor is reopened.

## Unconfirmed saves

A recoverable marker is written **before** sending POST. Network errors, timeouts,
5xx errors, malformed successes and interrupted requests are uncertain: a journal
may already exist. The draft stays recoverable and Save stays disabled across
refreshes. The user can check History in a separate tab, then explicitly confirm
that another save should be allowed. A definite 4xx rejection preserves input and
allows a manual correction/retry. Session changes cancel local responses; when
they interrupt a request, its retained marker stays conservative until reconciled.
There is no verified backend idempotency contract and no automatic POST retry.

## Following integrations

PR2 can reuse the controlled editor and hooks with an `initialValue` containing
transcript/content and supported metadata. Use a stable recording-specific
`draftId` (for example the take ID) so a transcript cannot replace a typed draft.
Keep capture, audio recovery, transcription and review transitions with the
recording feature. PR1 does not wire that transition.

PR3 can reuse the controlled fields and validation for editing, while owning
PATCH state and cancellation separately. Enable title/category input and payloads
only after the server publishes persisted response fields, field limits and an
agreed category vocabulary. Update validation, service round-trip assertions and
metadata tests together, then render/filter that persisted metadata in cards and
History. No local metadata fallback should be treated as saved journal data.

Verification uses `npm run test:frontend`, `npm run test:frontend:browser` and
`npm run build`. Browser tests run only against fictional local HTTP fixtures;
real microphone/provider quality and cross-browser release checks remain separate.
