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
Wheel navigation follows Today, Journal and Reflect. Entry/day and creation routes belong to
Journal; saved chat routes belong to Reflect. Settings remains outside the wheel sequence.
The saved weekly summary with two questions is the visible weekly generator. Older recap APIs remain.

## Verification

Use fictional fixtures and mocked providers. Run frontend unit tests and
`tests/frontend-connected-flow-browser.test.js`; run backend scoped-conversation tests alongside
existing reflection-chat suites against a disposable PostgreSQL database.
