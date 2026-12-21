# Current connected flow

See [Connected journal flow](connected-journal-flow.md) for the new entry → day → week navigation, chat scope and deployment migration. The earlier navigation design below is retained as historical context.

Current destinations are **Today · History · Reflect**. History contains **List / Calendar**
views of the same saved journals, with shared filters and return navigation that retains the view.

# Application navigation

AuraJournal retains its existing routes. Navigation groups express user intent:

| Control | Destination | Existing functionality |
| --- | --- | --- |
| New Journal | Shared Write/Record chooser | `/journal/new`, `/record` |
| Today | `/` | Daily home and recent journals |
| Journal | `/history` | Saved journals, search, filters, entry details |
| Journey | `/dashboard` | Activity, calendar and recent memories |
| Journey → Moments in Pixels | `/reflection?section=pixels#pixel-memories-heading` | Direct access to the existing weekly pixel section |
| Reflect → Weekly recap | `/reflection` | Week selection and saved weekly reflections |
| Reflect → Reflection Chat | `/reflection-chat`, `/reflection-chat/:chatId` | Saved conversations and source journals |
| Settings | `/settings` | Preferences and account utilities |

Moments in Pixels remains integrated into Weekly recap. `/memories` redirects to
that section and preserves a supplied `week`. No parallel gallery or calendar is
introduced. Both group and child states are visible; saved journal details belong
to Journal even when their contextual return points elsewhere.

## Shared shell

`AppShell` keeps route content mounted while opening navigation. Desktop uses a
fixed compact rail with an explicit Expand/Collapse control; explicit expansion reserves
a wider gutter so the rail never covers page content. Hover does not change the
rail or content position. Every link remains available
when collapsed, with an accessible name and native title. Secondary links do not
require hover. The mobile and recording drawers use a modal dialog with explicit
open/close, focus containment/restoration, Escape, and body scroll locking.

All creation controls reuse `NewJournalButton` and its preference-ordered method
chooser. Today owns a prominent creation action. Journal, Journey and Weekly
recap may show the floating action. Detail (which can become an editor in place),
new editors, recording, Reflection Chat and Settings do not show it. Opening
layout UI never starts a microphone or remounts recording. The shell's link
capture and early POP dispatcher continue to enforce feature-owned work guards.

## Journal context

`JournalLink` retains real hrefs and standard modified-click behavior. Accepted
same-tab activations capture a small `journalOrigin` in React Router history
state: authenticated account ID, timestamp, validated source URL, and vertical
scroll position. It carries no journal content, transcript, or chat message.
A detail refresh preserves history state. A copied URL or a new tab has no
source state and uses **Back to Journal**.

`journalNavigation.js` accepts only browsing destinations, including saved chat
routes. It rejects editor/detail return loops, expires context after 24 hours,
and rejects a different account's context. `internalDestination.js` allowlists
application paths and browsing search parameters, rejecting external URLs,
protocol-relative URLs, encoded/normalized path tricks, and auth loops.
Unknown query parameters and hashes are dropped. Context labels are derived
from the validated destination rather than supplied by callers.

History already owns its query, sort and filters in the URL. Journey owns month
and selected date. A direct single-entry calendar link includes the clicked date
in its return context. Reflection owns the selected week; pixel links also mark
the pixel section. Saved recap date links carry the recap through the filtered
Journal to detail. Calendar visualization modes were removed in the preceding
UI work and are not reintroduced.

Creation opens the authoritative saved journal with `replace`, preserving its
browsing origin. Discard returns to that origin (or Today for a direct editor).
Saved edits remain on the same entry and retain context. Confirmed deletion
replaces detail with the validated browsing source. Return controls use explicit
URLs; browser Back/Forward remain ordinary history navigation.
`useNavigationScroll` keeps a bounded, shell-local history-position map and
restores explicit same-account positions after asynchronously loaded lists grow.
Manual wheel, touch or keyboard input cancels a pending restoration.

## Authentication continuity

`AuthProvider` captures a validated private destination before redirecting to
Login. `authContinuation.js` stores only tab-local route metadata, timestamp,
account binding (when known), and validated journal origin in sessionStorage.
Login/Register switching and login refresh retain the continuation. It is
consumed once on authentication, expires after 24 hours, and falls back to Today
when missing, invalid, unavailable or bound to another account.

The last authenticated account ID in the tab also binds recovery after a full
page refresh with an expired cookie. Unexpected unauthorized events capture the
current workflow before clearing private UI and advancing the authentication
epoch. Intentional logout clears continuation and account-navigation metadata
and suppresses recapture by the private guard. Existing draft retention policy
is unchanged: unfinished writing can remain in the account-scoped draft store.

Recording review exposes the existing `record:<takeId>` identity in its `draft`
search parameter. Same-account sign-in can recover its journal text using the
existing store. Audio and transcript comparisons remain in memory and are lost
on departure. Reauthentication never starts capture or retries a mutation.
Uncertain save markers and edit-conflict checks remain authoritative. The
frontend continuation is a convenience; backend ownership, cookies, CSRF and
request-epoch checks remain the security boundary.

## Verification

Run `npm run test:frontend`, `npm run test:frontend:browser` and `npm run build`.
`frontend-navigation-context.test.js` covers destination/context validation,
expiry, logout and account isolation. `frontend-user-navigation-browser.test.js`
exercises browsing returns, browser history, refresh, drawer keyboard/focus,
recording continuity, work guards, save replacement, authentication and themes.
Browser tests use fictional local API fixtures and Chromium's synthetic media;
they do not verify physical microphones, live providers or production cookies.
