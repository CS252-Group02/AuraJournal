# Reflection chat backend

Reflection Chat answers questions about the signed-in user’s saved journals and what was said in the current conversation. Conversations remain until the user deletes the chat or account. Both messages in each completed turn are saved together.

New conversations get a short title based on their first message when the first reply is saved. If the provider cannot suggest a suitable title, the chat keeps **New reflection**. The title stays the same on later turns.

## Frontend contract

Use the authenticated API client with cookies, `Content-Type: application/json`, and the existing CSRF header on writes. Send `{}` when deleting a chat. Every response is marked `Cache-Control: no-store`.

| Method and path | Result |
| --- | --- |
| `POST /api/reflection-chats` | `201` with metadata. Send `{"journal_access_acknowledged": true}` to start an active journal chat. Older clients sending `{}` create a chat that needs confirmation. The chat starts at revision `0`. |
| `GET /api/reflection-chats?cursor=…` | Up to 20 summaries, most recently updated first. Pass `next_cursor` unchanged to continue. |
| `GET /api/reflection-chats/{chat_id}?before_revision=…` | Metadata and up to 30 completed turns, oldest first in each page. Pass `next_before_revision` unchanged to fetch older turns. |
| `PATCH /api/reflection-chats/{chat_id}` | Update journal access with `use_journals` and `expected_journal_access_version`. Returns the new chat metadata. A concurrent change returns `409`. |
| `POST /api/reflection-chats/{chat_id}/turns` | `200` with the completed turn. Use a new UUID for each new message and the current chat revision. `locale` supports `en` and `vi`. |
| `DELETE /api/reflection-chats/{chat_id}` | `204`. The chat and its messages are permanently deleted from the live database. |
| `GET /api/reflection-chats/support?country=VN&locale=vi` | Approved guidance and links for urgent and professional support. Country selection is explicit and the request contains no chat text. |

Render `reply` as plain text. New turns use `reflection`, `out_of_scope`, or `urgent_support`. Saved turns can also contain the earlier `mood_boundary` and `professional_support` outcomes. When `support_kind` is present, show the saved reply immediately and load the support section if the user selects a country. Keep the saved guidance visible if lookup fails.

Retry a network error with the original `turn_id` and message. A completed turn is replayed without another provider call, with its currently valid citations. On `409`, refresh the conversation and keep the draft. A stale consent change also requires the current `journal_access_version` before trying again. Honor `Retry-After` on `429`. Show the safe server error for `502` or `503` and retain the draft for retry. A `404` covers a missing chat and any chat that belongs to another account. The [JSON fixtures](fixtures/reflection-chat.json) include the successful response shapes, safety outcomes, and errors for development mocks.

AuraJournal uses recent saved turns from the current conversation to route new messages and resolve follow-ups, including after a reload. It sends up to eight recent turns within an 8,000-character budget and can look up to four older matching turns for a specific conversation recall request within that same budget. Recall answers refer to what was said in this chat and have no journal citations. Direct urgent disclosures still use the separate urgent-support response.

## Journal access and citations

The composer discloses that relevant messages from the current conversation and selected journal excerpts are sent to Groq. Sending the first message starts a journal chat. Previously enabled chats are ready to use. Chats with access off show **Continue with journals** once and remain readable until confirmed. Ordinary messages sent before confirmation receive HTTP 409.

Ask about a saved topic, an explicit date, the previous Monday through Sunday, or a random journal memory. A follow-up can refer to an earlier journal question or its entries. New journal answers use current excerpts, so past journal-derived replies are kept in the visible transcript and excluded from the provider’s replayed message history. Answers cite the entries used and end without a follow-up question. The browser supplies its IANA timezone for relative dates, with UTC as the API default.

Turns include a `sources` array with `entry_id` and `journal_date` for each validated citation. Link each source to `/journal/{entry_id}`. Phase 1 turns have an empty array. If an entry changes or is deleted, its citation disappears from the saved turn and the reply remains readable.

Topic search can match English and Vietnamese versions of the same topic. The chat searches your entries using the topic from your question and its direct translation. Any requested date range applies to both. Replies use your selected language and cite the original entries.

Access and source versions are checked before provider work and at save. An in-flight reply based on stale consent or edited sources is discarded.

## Staging and verification

Apply Alembic revision `0012` and rerun `scripts/database-runtime-role.sql` after upgrading a restricted PostgreSQL deployment. Reflection Chat is enabled by default in all environments. Set `REFLECTION_CHAT_ENABLED=false` in the API environment and restart the API to disable its routes. For staging verification, check the support guidance and directory links and test the configured model with fictional journals. Provider-backed turns require the existing `GROQ_API_KEY`. A normal reflection uses separate classification, generation, and reply review calls. Direct urgent disclosures covered by the local rules use a fixed response and can succeed when the provider is unavailable. The bundled urgent directory points to [the Vietnam listings from Find A Helpline](https://findahelpline.com/countries/vn). Other countries and professional support use general guidance until a suitable local listing is reviewed.

### Groq recovery

If review finds that a safe reflection request received an unsafe, ungrounded, or poorly formatted draft, the chatbot can generate and review one simpler reply within the same turn budget. If review identifies a request that needs support or a scope boundary, the API saves the corresponding localized response. An uncertain safety verdict or a second draft rejection ends the attempt, with the user's message still available to retry.

Chat sends distinguish `reflection_review_rejected` from `reflection_invalid_output` in the `code` field of the `502` response. The browser asks the user to rephrase a rejected message and keeps the same draft available. An unchanged retry reuses its turn ID. Editing the text starts a new turn.

Reflection Chat gives provider work a 30-second turn budget and caps an individual call at 10 seconds or the remaining budget. Recoverable transport and output failures get one retry of the failed step. With `REFLECTION_GROQ_FALLBACK_MODEL` set, that retry uses the second model. With it empty, it uses `GROQ_MODEL` again. Both GPT-OSS models use strict structured output and every generated reply still passes local citation validation and AI review. A provider rate limit returns `429` with `Retry-After`. The browser keeps the draft available for retry. The backend rechecks the session, journal consent, and source versions before resending a failed request.

Use the commands below with fictional cases to verify each model before enabling fallback. Each command makes up to 22 provider calls and prints outcome, citation count, and latency. Use `--case urgent_support` to rerun a single case after a cooldown.

```sh
python scripts/check-reflection-groq.py --model openai/gpt-oss-120b
python scripts/check-reflection-groq.py --model openai/gpt-oss-20b
```

The local check with the tightened mixed-language prompt passed **5/5** on `openai/gpt-oss-120b` with a median of **2.77 s**. `openai/gpt-oss-20b` passed **4/5** in the continuous run with a median of **2.14 s**. Groq rate-limited that run’s urgent-support classification. The targeted urgent-support retry passed in **1.08 s**. These times describe the local fictional checks. The fallback setting is opt-in, and a Groq outage or shared quota can affect both models.

For the full local browser smoke test, start the app with `npm start` on `localhost:5173` and `localhost:8000`, then run `node scripts/smoke-reflection-chat-browser.js`. Use `BROWSER_BIN` if Chromium is installed outside the default locations. The check makes live Groq calls with three fictional messages, verifies citations and persistence after reload, and deletes its disposable account.

Run `python -m pytest tests/test_reflection_chat.py tests/test_reflection_chat_context.py tests/test_reflection_chat_journals.py tests/test_reflection_provider_recovery.py -q` from `src/backend` with the disposable PostgreSQL `TEST_DATABASE_URL`. Tests use fake provider transports. For a live check, ask about a fictional journal in English, reload the conversation, follow up in Vietnamese, then ask what you asked earlier. The journal replies should cite the fictional entry and the chat recall should use the same conversation without a journal citation.

## Phase 1 frontend

The protected `/reflection-chat` workspace includes desktop history, mobile
history drawer, new/resumed conversations, older-message pagination, composer,
plain-text replies, explicit country support lookup, and confirmed deletion.
Weekly recap remains at `/reflection`. English UI offers an English/Vietnamese
reply selector (initially based on browser language).

Unchanged retries retain their turn ID; editing a failed message creates a new
submission. Conflicts reload metadata/history and require explicit resend.
Cooldowns honor `Retry-After`. Switching chats cancels local requests; a server
turn already running may still save, so history reloads when returning. Drafts
and pending IDs stay in memory and clear on account changes or workspace exit.

Frontend checks: `npm run test:frontend`, `npm run build`, and
`BROWSER_BIN=/usr/bin/brave-browser npm run test:frontend:browser`. Browser checks
use fictional mocked API data. Live staging and support-owner sign-off remain
required before enabling the feature for testers.

## Phase 2 frontend and review handoff

Starting or continuing a journal chat requires the disclosure shown in the workspace. The confirmation is versioned and conflicts reload the conversation. Returned citations link to the underlying journal and are refreshed when history reloads.

Phase 1 and Phase 2 frontend work was delivered as six and two logical commits,
respectively, and merged into `main` through PR #67. Follow-up retrieval, provider
recovery and later backend fixes are also merged. The former stacked frontend
branches are no longer awaiting a merge.

Before tester release, record staging verification with fictional English,
Vietnamese and mixed-language journals: natural reflection, all routing outcomes,
unknown-country support fallback, an older relevant source beating a recent
weak match, consent changes during generation, and edited/deleted citations.
Assign and record a support-resource review owner before enabling the backend
feature flag. Local mocks do not establish live model quality or resource review.

Historical Phase 1/2 frontend verification (2026-11-28): 224 frontend tests, 33 browser checks
(including the existing account/gallery/AI-contract regressions), and production
build passed. Browser checks ran with headless Brave and fictional API fixtures;
PostgreSQL, live provider behavior, and joint staging sign-off were not exercised.

See the [Phase 3 retrieval benchmark](reflection-retrieval-benchmark.md) for the semantic comparison and the Groq conversation-context checks.


## Phase 3 frontend validation and release handoff

Contextual lexical retrieval is implemented on `main`; embeddings remain deferred
under the [benchmark decision](reflection-retrieval-benchmark.md). The frontend
continues to use the existing API, journal consent disclosure and source links.
It sends only the current message and turn metadata; retrieval context stays on
the backend. No new retrieval controls, confidence scores or semantic-search
claims are introduced.

History reads finish independently of failed turns. A successful turn refreshes
history and supersedes the older read. History errors retain the loaded chats
and cursor and expose the existing retry action. Account changes and unmounts
still cancel requests and discard late responses. Draft and turn-ID retry
behavior is preserved.

Automated client checks use scripted fictional API responses. They cover English,
Vietnamese and mixed-language dependent follow-ups, topic changes, explicit date
ranges, older returned citations and empty evidence. They also cover history
recovery after a failed send, keyboard activation of history retry, opt-out
during generation, edited/deleted citation removal and account/chat isolation.
They establish request and presentation behavior, not live retrieval quality.

### Local validation results

On 2026-11-28, `npm run test:frontend` passed **231 tests** and
`npm run test:frontend:browser` passed **39 checks**, including the existing
account, gallery and AI-contract regressions. The focused chat suites contributed
20 state/API tests and 14 browser checks (the parent suite plus 13 scenarios).
`npm run build` and `git diff --check` also passed.

Browser validation used headless Brave with fictional local API fixtures.
No PostgreSQL integration tests, live provider calls, retrieval benchmark reruns
or joint staging checks were performed for this frontend change.

### Pending joint staging evidence

Every row below remains **pending** until a reviewer records the deployment/model,
fictional case, result, reviewer and date. Backend benchmark results are separate
evidence and do not mark a staging scenario complete.

| Scenario | Expected observation | Status |
| --- | --- | --- |
| English, Vietnamese and mixed-language follow-up | Follow-up uses the intended prior topic; source links open the supplied entries | Pending |
| Topic change | The next response reflects the new topic without borrowing unsupported prior journal facts | Pending |
| Explicit current-message date or range | Returned sources honor the current dates, without inheriting prior dates | Pending |
| Older strong match and recent weak distractor | The older relevant evidence is retrieved and its dated link is shown | Pending |
| No relevant evidence | Reply avoids claims about journal history; no invented citations appear | Pending |
| Disable journals during generation | No late local reply appears; draft and saved messages remain; future sends use the disabled setting | Pending |
| Edit or delete a cited entry | Reloaded history omits invalid citations; saved messages remain readable | Pending |
| History/provider error and revision conflict | History and draft recover through explicit actions without duplicate turns | Pending |
| Switch chat/account with a pending response | Consent, drafts, replies and sources stay within their originating account/chat | Pending |
| Reflection and boundary/support routes | Natural reflection, refusals and support outcomes work in both languages | Pending |

**Support-resource review owner: unassigned. Joint staging sign-off: pending.**
Record the assigned owner and reviewed guidance/directory metadata before enabling
the feature for testers. The professional-support path's missing approved
resource links remains a separate release follow-up. This frontend change does
not alter support policy or resource metadata.
