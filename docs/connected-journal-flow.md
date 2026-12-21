# Connected journal flow

Today → Write/Record → Review → Save → Entry → View day → View week.
Journal's List/Calendar views also open the day review. Entry, day and week discussions
appear in the book beside their source material. No action sends an AI message automatically.

## Deployment

From `src/backend`, run `python -m alembic upgrade head` before starting the updated API.
Revision 0014 adds nullable conversation context and an owner/context uniqueness constraint.
Existing chats remain unrestricted journal conversations. No provider configuration changes.
Roll back the application before downgrading 0014; downgrading removes scope information.

## Contracts

`POST /api/reflection-chats` accepts optional `context`: `entry:<UUID>`, `day:YYYY-MM-DD`,
or `week:YYYY-MM-DD` (Monday). Scoped creation is atomic and resumes that owner's existing
conversation. Unscoped creation retains its previous behavior. Chat metadata returns `context`.
Scope is immutable: entry/day/week discussions are independent histories.
Queries use journal dates and ownership constraints, even when a message requests another date.
A deleted source entry returns 409 on further turns; source edits during generation return 409.
Day/week reads are bounded by the existing excerpt limits and report limited selections to AI.
Day discussions introduce no daily-summary generation endpoint.

`/journal/day/:date` stores selection and discussion in `entry` and `discuss` query parameters.
`/reflection` uses `week`, `discuss`, and optional zero-based `question`. Selecting a question
prefills the composer. Sources return to the discussion through the existing journal-origin state.
`/dashboard` redirects to Journal's calendar or its selected day; old chat URLs remain usable.
Wheel navigation follows Today, History and Reflect. Entry/day and creation routes belong to
History; saved chat routes belong to Reflect. Settings remains outside the wheel sequence.
The saved weekly summary with two questions is the visible weekly generator. Older recap APIs remain.

## Connected view layout

Day review keeps date navigation, selectable journal rows and actions in separate groups.
New journal is primary; Discuss day and View week are secondary. The selected journal stays
readable in the preview, with Open entry above its full text. Long titles wrap and selection
uses both a border treatment and `aria-pressed`. Saved entries retain View day in metadata.
Day, entry and weekly discussion actions use wrapping control groups; embedded discussions
separate Back and the context heading from messages and the composer. Keep labels short,
use existing theme tokens and add no explanatory copy.

## History: two views of saved journals

History stays at `/history`. List is the default; `view=calendar` displays the month grid.
The visible History heading and List / Calendar switch identify one collection with two views.
Search, categories, date range and the AI-reflection filter apply to both views. Sorting and
Recently opened appear only in List; the sort value is retained when changing views.
Search stays visible; Filters expands the optional controls. Active filter chips remain visible
when Filters is closed, keeping the selected view and its results easy to reach on small screens.
Calendar counts reflect matching entries within its displayed month. Empty months retain the
grid; failed requests show Retry and disable day links until activity can be read reliably.

Opening a calendar day retains its month, selected date and filters. Back to History restores
that URL, including after opening an entry, returning to the day, changing days or discussing
the day. A single validated, account-bound History ancestor travels with the existing return
metadata; no journal text is included. Direct links still fall back to History's default List.

## Verification

Use fictional fixtures and mocked providers. Run frontend unit tests and
`tests/frontend-connected-flow-browser.test.js`; run backend scoped-conversation tests alongside
existing reflection-chat suites against a disposable PostgreSQL database.
The connected browser suite checks light/dark layouts at 1440, 900, 390 and 320px, long
English/Vietnamese journals, selection/focus, empty days and loading/error recovery. Set
`BROWSER_BIN` to an installed Chromium browser and optionally `SCREENSHOT_DIR` to save
review images. Browser tests use a temporary Vite server and mocked APIs, then close it.
