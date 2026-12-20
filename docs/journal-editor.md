# Journal creation and draft recovery

Today shows Write and Record side by side, with the preferred method from Settings highlighted. The
navigation menu and the floating New Journal control open the same method chooser. Write opens the protected
`/journal/new` route; Record opens `/record` as a spread in the same book.
Existing detail, History, Dashboard, reflection, account and gallery URLs stay valid.

## Current API boundary

The [journal API](journal-api-contracts.md) supports persisted `title` and
`category` alongside content and `journal_date`. Write, Record review, and
saved-entry editing share the same optional title and category controls. A blank
title or the Uncategorized option clears the saved field when editing.

Content is nonblank and at most 5,000 Unicode code points before trimming, matching
the Python contract. Pasted input is retained in full and validated, never silently
truncated. Dates are real `YYYY-MM-DD` calendar dates, years 0001–9999. The initial
date uses the browser's local day; the server receives it explicitly.

## Ownership and reuse

- `JournalEditor` renders controlled fields, validation, save feedback and actions
  for new writing, recording review and saved-entry editing. Edit-specific labels,
  lock states and reconciliation feedback are supplied by the owning workflow.
- `useJournalDraft` owns the draft and synchronous device recovery writes.
- `journalDraftStorage` serializes only title, category, content, date, version,
  activity time and the unconfirmed-save marker. Saved-entry edit drafts also keep
  a whitelisted original snapshot (ID, content, journal date, title, category,
  and creation/update timestamps) to detect conflicts and build partial updates.
- `journalValidation` defines the draft model, validation and supported payload.
- `journalServices` uses the existing cookie/CSRF/session-aware `api()` client.
  A no-cache identity preflight rejects a stale tab whose cookie account changed
  before it can send the displayed account’s writing.
- `useJournalSave` owns validation, the submission lock, request timeout, account
  cancellation and save outcome. It does not automatically retry POSTs.
- `useJournalEditor` coordinates the shared draft, save, replacement, discard,
  navigation protection and confirmed-save transition to `/journal/:id`. Both
  `JournalEditorPage` and `RecordedJournalReview` compose this same owner.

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
navigation use `beforeunload`. Capture and review use this same guard, with exactly one active owner at a
time. Capture disables its registration when the review owner mounts. The
recording engine remains mounted across the transition.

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

## Recorded journals

The `/record` route keeps `useRecordFlow` mounted during capture, finalization,
optional proofreading and shared-editor review. `TranscriptView` renders live
text and processing playback only. `RecordedJournalReview` combines the shared
journal owner/editor with audio playback, original/unconfirmed/upload comparisons,
transcription retry/cancellation and explicit draft replacement. The legacy
recording textarea, editable buffer, Save handler and save service are retired.
`VITE_RECORD_IDEMPOTENT_SAVE` is no longer used; all creation uses the current
non-idempotent journal API and the shared conservative recovery policy.

`recordFlow` generates a stable `takeId` when a take starts. Its `reviewText` is an
initial candidate, never an independently editable journal. `reviewPending`
prevents the transient local-review phase before automatic upload from mounting
an editor. Once stable review mounts, `claimReview()` transfers editable-content
ownership permanently for that take. Late AI/stream results remain generation-
and phase-guarded. Subsequent upload results are comparison proposals even when
the user has intentionally cleared their journal. Explicit replacement updates
the shared draft and confirms before replacing existing writing. Saving is
blocked both visually and synchronously while transcription is pending.

Shared draft IDs are `record:<takeId>`, separate from typed `new` and every other
take. Initialization persists once per mounted owner, including an empty recorded
draft, and restored edits take precedence over seed text. StrictMode does not
repeat the initialization write or submission. The same 24-hour expiry and
account/tab scoping apply.

The ready recording screen lists unfinished recording journals, newest first,
without journal-content previews. It discovers the shared draft keys directly,
so there is no separate index or recovery pointer to become stale. Resume opens
`/record?draft=record%3A<takeId>`, which can also be refreshed or deep-linked in the
same account/tab. Corrupt records remain visible as unavailable; expired records
are removed according to the shared policy. A bad key cannot hide valid drafts.

Recovery restores journal text/date/metadata and an unconfirmed-save marker only.
It explicitly explains that audio and source comparisons were in memory and are
no longer available. Neither audio Blobs, object URLs, transport state nor original
transcript alternatives are stored. Navigating away releases in-memory resources;
kept journal text remains discoverable. "Keep draft and record another" preserves
the current record before releasing audio and starting a separate take. Intentional
discard removes only the selected record; confirmed save clears that record,
releases the audio and replaces the route with the saved journal detail. Failed
saves keep both the journal text and in-memory audio. Cleanup failures are reported
without offering a silent duplicate POST.

## Saved-entry editing

`EntryPage` reads only `GET /api/entries/{id}` through `useJournalEntry`. Requests
are cancelled/superseded on ID, account and authoritative-state changes. Detail
loads never fetch the entire collection. A failed background refresh keeps an
already displayed journal/draft; missing or foreign entries share the not-found
state. Recently opened storage contains only the account-scoped entry pointer.

`SavedJournalEditor` composes the controlled editor with `useJournalEdit`, shared
validation, device recovery and the same navigation guard. It uses `edit:<id>`
draft identities, isolated from `new`, recordings and other entries. Only meaningful
content/date differences are sent with PATCH; creation still uses POST. Whitespace
normalization follows the backend and no-op submissions are disabled. Cancel
confirms before discarding meaningful edits and does not mutate the server.

An edit draft's original snapshot is retained with its text under the same
24-hour, per-account/per-tab privacy policy. Restored text is compared with the
latest detail read. A changed or missing original snapshot blocks submission;
the user sees the current saved version and must explicitly choose a new baseline.
An additional authenticated identity check and no-store detail read precede each
PATCH. **This is client-side conflict detection, not atomic optimistic locking:**
the current API has no ETag/version precondition, so another writer can still
change the journal between that GET and PATCH.

A request marker is stored before PATCH. A network error, timeout, invalid success
or 5xx is reconciled by reading the same entry. If content/date match the intended
result, the authoritative server entry completes the edit without a second
mutation. Otherwise the draft stays locked until another check. Allowing a retry
requires a fresh read and explicit acknowledgement that the earlier request may
still finish. A different server version requires conflict review. These messages
never instruct users to search History for a duplicate creation.

Content-only, date-only and combined changes retain the same ID/created_at.
Authoritative PATCH responses determine AI state. Content changes invalidate AI
output and old imagery according to the backend; date-only changes preserve them.
The artwork disclosure is shown for content changes. Summaries remain explicit
user actions; editing aborts outstanding local summary requests and rejects late
responses. The frontend never automatically regenerates summaries or artwork.

## Journal presentation and History

`journalPresentation` prefers the saved title and derives a heading from the
writing when the title is unset. It also supplies bounded previews. Calendar date
labels and month groups use `journal_date`; creation and
modification timestamps are labelled separately in detail. Shared cards, recent
entries and Dashboard journal previews use the same text presentation.

History always sends an explicit `sort=newest|oldest`, including unfiltered reads,
because the bare collection endpoint defaults to creation-time ordering. It uses
one collection query with literal content search and inclusive date boundaries;
the existing AI-reflection selector is a local predicate over those server
results. Category filtering remains a frontend follow-up. New-entry automatic
titles use the save flow described below. Query text is debounced; URL navigation
cancels old debounce work, and consecutive filter actions compose against the
current URL. Invalid ranges/dates/search lengths do not issue a collection read.

Same-account results remain visible during background refresh/failure and are
cleared on session changes. Recently opened entries are omitted during filtering;
if needed, their current body is read with the detail endpoint instead of fetching
an extra collection. A lightweight journal-change notification invalidates mounted
collection readers after saves/deletes/summary changes; it caches no journal data.
Readers also refresh on focus. Existing Pixel Memories feed/image loaders retain
their no-store, focus/polling and image-resource lifecycle.

## Metadata and recovery

Edit recovery compares content, date, title, and category with the latest saved
entry before confirming an uncertain update. Drafts created before the metadata
fields were enabled remain readable. The backend uses migration `0013` for the
stored fields and category constraint.

Verification uses `npm run test:frontend`, `npm run test:frontend:browser` and
`npm run build`. Browser tests run only against fictional local HTTP fixtures;
real microphone/provider quality and cross-browser release checks remain separate.

## Automatic titles for new journals

Write a title yourself or leave the field blank when preparing a new written journal
or voice transcript for review. A blank or whitespace-only title sends the draft
text to the authenticated suggestion endpoint. When Category is also automatic,
`POST /api/ai/suggest-metadata` obtains both fields in one request. With a manually
chosen category, `POST /api/ai/suggest-title` supplies the title. Groq
suggests a brief title in the journal's language, normally 3–8 words and at most
100 characters, using the recorded content as evidence.

For writing, **Review journal** prepares suggestions without creating an entry.
For recordings, suggestions are prepared automatically when the final transcript
review opens. Empty or oversized transcripts wait for corrections and a manual
**Review journal** action. Preparation temporarily locks fields and shows
**Generating title…** or **Choosing category…**.

After preparation, **Ready to review** shows editable title/category values.
The writer can change any field, then explicitly choose **Save journal**.
Changing text or date preserves the displayed metadata. Clearing a suggestion is
also respected. Saving never invokes generation again. The account is checked
before sending text to Groq and again before the journal creation request.
**Saving journal…** creates the entry through the existing `POST /api/entries`
contract with its own 30-second timeout.

Optional generation has a separate 2.5-second deadline. Provider outages,
disabled generation, invalid output and quota failures use `Journal · YYYY-MM-DD`
locally, preserving all writing. The review step displays the fallback and an
unavailability notice before saving. Late title output is ignored.
Authentication, permission, invalid journal data, account changes and cancellation
still stop submission. Identity is verified again before POST even after fallback.
Generated or fallback titles retained after a rejected submission are reused.
Uncertain submissions retain the existing recovery marker and duplicate protection.

Saved-entry edits continue to accept an explicitly cleared title. The backend
title field remains optional for existing API clients. Draft text, audio and
generated title output are kept within their existing account/recovery boundaries.

Title-flow verification passed 287 frontend unit tests, 28 focused written/voice
browser checks and the production build. Provider responses were mocked. Account
and saved-entry editing browser regressions also passed. The broader navigation
suite still fails its previous-week pixel-memory return-link assertion. The same
failure reproduced in a detached checkout of baseline `cc7c959`, before these
title changes. Browser execution required running outside the local sandbox after
Chrome/Edge debugger commands timed out within it.

## Automatic categories for new journals

Leave Category on **Choose automatically** to classify a new written journal or
reviewed voice transcript through Groq. Select a category yourself to save that
choice. The editor describes when journal text is sent to the provider.

Classification uses the main recorded activity. Personal covers everyday life and
relationships, Study covers academic learning, Work covers professional duties,
and Habits covers deliberate routines. Other covers topics outside those groups
and balanced mixed-topic entries. Category keys are the existing lowercase values.

An automatic category and blank title share one metadata request and one shared
AI budget charge. A manual title is preserved while only the category is requested.
Two manual values skip Groq and still enter review. The interface shows
**Choosing category…** during optional generation and **Saving journal…** only
after the writer explicitly confirms the reviewed draft.

The optional request has a 2.5-second deadline. Recoverable failures, invalid
output and throttling display Uncategorized during review. A missing title uses
the current date-title fallback in the same case. The writer can adjust both
values before saving. Permission and authentication errors, cancellation and
invalid journal data retain the
current recovery behavior.

Successful suggestions are validated and persisted in the device draft before
submission. The review stage is stored alongside the fields, so refresh restores
**Save journal** without repeating generation, including intentionally blank
metadata. Older drafts without a review stage still enter review normally.
Rejected saves reuse displayed values, and uncertain saves retain the existing
duplicate protection. Editing a saved entry accepts explicit category
changes or clearing the category. Existing entries receive categorization when
their author chooses a category through editing.

Automated checks use fictional journals and mocked providers. Bilingual cases
verify transport and schema handling for each category, mixed topics and embedded
instructions. They establish the API and save behavior. Actual model category
quality still requires checking the suggestions against the writer's journal.

Verification completed with 168 focused backend tests, 303 frontend unit tests,
60 browser checks across written/voice creation, account controls and saved-entry
management, plus the production build. Backend integration used disposable
PostgreSQL schemas. Provider responses were mocked throughout these checks.

## Metadata review verification

The writing and recording browser checks cover separate preparation and creation,
editable suggestions, provider-disabled fallback before saving, refresh without
regeneration, manual metadata and intentionally cleared suggestions. Shared unit
checks cover cancellation, account changes, invalid output, timeout and uncertain
creation recovery. Provider responses are mocked, with no live Groq calls.

Saved-entry editing and API contracts are unchanged. This rewire needs no database
migration or new environment setting. The optional preparation window and AI
allowances remain unchanged.

Verification for the review rewire passed 308 frontend unit tests, 32 focused
writing/recording browser checks, the account-control and saved-entry editing
browser suites, and the production build. The broader navigation run found two
existing failures, both reproduced against unchanged parent `a1382ba`:

- `frontend-user-navigation-browser.test.js` loses the previous Moments in Pixels
  week parameter on return.
- `frontend-creation-flow-browser.test.js` intermittently fails to restore the
  Weekly recap scroll position. It passed the first baseline run and failed the
  second baseline run.

These navigation failures remain separate from metadata preparation and saving.
