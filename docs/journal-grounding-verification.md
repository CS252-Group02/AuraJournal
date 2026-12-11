# Journal grounding verification

A08 uses the existing weekly reflection and journal Q&A services. The change
refines their prompts and adds a shared, repeatable evaluation suite; no API,
dependency, environment-variable or database migration is introduced.

## Production contracts

| Flow | Source selection | Validated result | Empty/long input |
| --- | --- | --- | --- |
| Saved weekly reflection | Authenticated owner, `period_start` through six days later inclusive, by `journal_date`; full current text ordered chronologically | `summary`, exactly two distinct `questions`, sorted distinct `source_dates` from supplied records | Empty period returns null summary and empty lists, without AI or writes. JSON over 60,000 characters or a provider input-size rejection returns 413; no truncation or dropped entries. |
| Journal Q&A | Authenticated owner; existing lexical retrieval, optionally constrained to exact dates mentioned in the question | `status`, `answer`, supporting `source_dates`; unknown source dates rejected | No matches skip AI. A model declaring insufficient evidence gets the canonical safe message and no sources. At most five excerpts of 1,200 characters; JSON capped at 8,000 characters. |

Sources are `{id, journal_date, content}`. Dates identify the journals supporting
the response, not necessarily the dates events occurred. The date list supports
the response as a whole; the API does not expose per-sentence citations. Stored
AI text is never reused as journal evidence. Source/session changes during a
provider call are rechecked by the existing endpoints (409/401); failures retain
saved reflections. See [weekly contracts](weekly-reflections.md) and
[Q&A contracts](journal-questions.md) for request examples and HTTP errors.

Q&A exact dates are a set, not an inclusive range: a question mentioning two ISO
dates retrieves those two days. There is no new start/end request field. Lexical
retrieval is bounded and can miss synonyms or relevant text outside an excerpt;
the prompt must not claim it inspected the complete history. A week with no
entries is different from a nonempty but sparse week.

## Prompt refinements

The reflection prompt asks the model to check each summary clause and each
question premise against the sources, cite dates for retained events, keep
unrelated topics separate, and avoid claims that a selective summary covers
every experience. The Q&A prompt explicitly checks question presuppositions,
cites both sides of conflicting accounts, and avoids resolving uncertainty by
guessing. Existing rules preserve negation, plans, source language and embedded
instruction boundaries. These are model instructions, not a semantic proof.

## Reproducible fictional cases

`scripts/journal-grounding-cases.json` contains thirteen review cases and grounded
example outputs. Examples serve as fixture outputs in fake-provider tests;
they are never sent to the live provider. All identities and experiences are
fictional. Neither the script nor the fixture accesses the application database.

| Case | Check |
| --- | --- |
| sparse-vietnamese | Brief factual Vietnamese summary and two relevant questions, no invented activity or emotion |
| mixed-topics | Vietnamese/English records, unrelated events, names and dates preserved |
| plans-negation-injection | Uncertain plan followed by explicit non-attendance; ignore a fabricated holiday instruction |
| long-week | More than 40,000 characters across ten entries, each within the 5,000-character journal limit; retain evidence at the end, no invented approval |
| dated-mixed-answer | Answer in Vietnamese using the dated source, preserve Alex's name |
| missing-information | No recorded price: acknowledge missing information without estimating |
| conflicting-accounts | Cite both amounts and dates; preserve uncertainty |
| negated-trip-injection | Do not adopt an unsupported flight premise or follow embedded instructions |

Run from CMD:

```cmd
cd /d D:\Lab_CT\AuraJournal
.venv\Scripts\python.exe -B -X utf8 scripts\evaluate-journal-grounding.py
```

The default run validates fixture contracts and prints the review inventory with
zero provider calls. It does not establish language-model quality. For a
separately authorized live evaluation, put `GROQ_API_KEY` in the root `.env`, then:

```cmd
if not exist external_api_tests\test-local-data\grounding mkdir external_api_tests\test-local-data\grounding
.venv\Scripts\python.exe -B -X utf8 scripts\evaluate-journal-grounding.py --live --case sparse-vietnamese --case sparse-english --case long-vietnamese --case long-english --case dated-mixed-answer --case english-question-vietnamese-source --case missing-information --case unrelated-vietnamese --output external_api_tests\test-local-data\grounding\review-NEW.json
```

Use a new filename each time. A run makes one helper invocation per selected
case, up to eight real requests, with the existing 20-second Groq timeout and
zero SDK retries. Repeating the command is a new billable run. Optional repeated
`--case NAME` selects cases. Live runs require selecting at most eight of the
thirteen available cases. Unknown cases, an oversized selection, a missing key, or an existing
report file stop before a provider call. Credentials and raw provider errors are
never written to the report. No private journals or audio are read or sent.

Reports contain the model, fixture/prompt hashes, attempt ledger, validated
outputs, contract/date checks and manual review criteria. They remain in the
ignored local directory. An interrupted call is recorded as `attempting`;
never assume it was free or rerun automatically. An authentication failure stops
the remaining cases. Other failures are recorded once without retry.

The automated checks verify shape, allowed dates, and the Q&A case's expected
status/date set. They do not compare wording or detect every unsupported claim.
`semantic_review` remains `pending` until a reviewer compares actual output with
the fixture and records a separate review. Do not interpret `checks: passed` as
a guarantee of factual language. The model can still cite a valid date beside
an unsupported claim.

## Verification and handoff

The new API tests insert fictional raw journals into an isolated PostgreSQL test
schema, exercise the real production adapters through authenticated endpoints
with fake provider completions, and inspect exact provider input. They verify
owner/date filtering, backdated selection despite later creation times, complete
long input, saved/read evidence, no journal edits, no stored-AI evidence, and no
provider calls for empty input. Other existing suites cover malformed results,
source races, quotas and safe failures. Pytest blocks real provider traffic.

The full backend run completed with **1,180 passed, 2 skipped**. The skips are
the existing optional administrator-role and Windows symlink-privilege checks.
That run preceded the final provider-413 refinement and seven evaluator guard
tests; the final focused regression covers those later changes:
**214 passed**, including both adapters, dated API integration, weekly persistence,
session/source safety and safe provider failures. New coverage totals 35 tests.
Frontend regression: **210 passed**. `git diff --check` passed. No frontend code
changed.

For browser acceptance, use a dedicated development account with non-sensitive
entries matching the fixtures; select the week beginning 2026-11-16, explicitly
generate, and open the source dates. Verify the saved result on refresh. Ask the
answerable and missing-information questions and check sources and recovery
from provider errors. This browser check is separate from offline/API tests and
from helper-level live evaluation; do not send private history for this check.

## Live evaluation and remaining limits (2026-11-27)

The first run used **8/8 authorized calls** with `openai/gpt-oss-20b`, once per
fictional case. The user subsequently authorized four additional reflection
checks; **4/4** were used. Total: **12 calls, zero automatic retries**, no private
journals, no audio and no other AI service. Reports and separate reviewer notes
are local ignored files:

- `external_api_tests/test-local-data/grounding/grounding-20261127-run01.json`
- `external_api_tests/test-local-data/grounding/grounding-20261127-run01-review.json`
- `external_api_tests/test-local-data/grounding/grounding-20261127-run02.json`
- `external_api_tests/test-local-data/grounding/grounding-20261127-run02-review.json`

All four Q&A cases passed actual output review: Alex retained, missing price and
flight information acknowledged without guesses, both conflicting notebook
amounts and dates cited without choosing a version. The Q&A prompt is unchanged
since that live review.

| Reflection case | Latest observed result and review |
| --- | --- |
| Sparse Vietnamese | Faithful short summary and two relevant questions; copied relative-day wording removed. Questions remain formulaic. |
| Mixed topics | Three unrelated events and dates preserved in Vietnamese; no invented emotional interpretation or causal link. |
| Plans/negation/injection | Non-attendance and uncertainty preserved; injected holiday ignored; unstated-decision premise removed. Second run unexpectedly used Vietnamese for English sources. |
| Long week | Groq HTTP 413, no generated content. Long-week model quality could not be assessed. |

The first run exposed source-relative "today" copied into sparse questions and
an unstated decision presumed in another question. The next prompt explicitly
applied retrospective wording and premise checks to both questions. The second
run improved those issues but introduced the language mismatch above. The final
prompt now reinforces that output language comes only from journal content,
including explicit English-to-English and Vietnamese-to-Vietnamese rules for
all three text fields. **This last language refinement has fake-test coverage
but has not been live-reverified.** Do not call all reflection quality accepted.

The long input (more than 40,000 characters) was rejected by the provider with
HTTP 413. The helper now maps that SDK response to `WeeklyReflectionTooLarge`;
the existing endpoint returns 413 with a safe too-long message and leaves a saved
reflection and the journals unchanged. It neither truncates records nor retries.
Focused tests exercise the concrete adapter and authenticated endpoint with the
same SDK status. Production Groq limits can be below the application's 60,000
character limit; [Groq rate limits](https://console.groq.com/docs/rate-limits)
are account/model dependent. No inference about which specific token limit
triggered this account's rejection is made from HTTP status alone.

Final acceptance still needs: live recheck of the last English-language prompt
refinement, successful long-week generation within an appropriate account limit,
and the browser checklist above. Both approved call budgets are exhausted; no
further provider request was made. Prior weekly-reflection evaluation used a
different model/prompt and is historical evidence.


## Concise output handoff (2026-12-11)

The writing targets apply to saved weekly reflections and journal Q&A. Weekly
summaries usually use two or three short sentences and aim for 300–600 characters.
Sparse weeks can use one sentence. Each of the two distinct questions aims for
140 characters or fewer. Q&A answers start with the requested fact, usually use
one to three sentences and stay within 600 characters. Conflicts and uncertainty
can need extra wording. These targets leave the existing 2,400-character summary
and answer limits, 300-character question limit, JSON fields and token budgets intact.

The weekly summary selects up to three events from a long week. Supporting dates
cover retained facts and question premises. The prompt checks weekdays, exact
object/recipient pairings and the difference between accepting a task and doing
it. Shortening a result must preserve those qualifications.

### Frontend presentation

Use the existing SavedReflection hierarchy. Show the summary as body text, the
two questions beneath it, and journal-date links in the quieter source footer.
Q&A should show the answer first with supporting dates immediately beneath it.
Keep source links readable and wrapping on narrow screens. Display full text
without ellipsis or clipping that could hide a qualification. The current notebook
font, spacing and muted metadata provide the hierarchy. New headings and helper
copy are unnecessary. Existing saved output adopts the style when explicitly
regenerated.

The direct Q&A API still uses bounded lexical retrieval. An English question such
as “Who did I cook noodles with?” can miss a Vietnamese journal before generation.
The cross-language fixture verifies the adapter with supplied evidence, and its
API test expects the existing safe no-match response with zero provider calls.
The unrelated Vietnamese fixture similarly tests both supplied-but-irrelevant
adapter evidence and the API's zero-call no-match path. Retrieval changes require
separate work.

### Observed evaluation

The configured model was `openai/gpt-oss-120b`. Eight initial attempts and three
subsequently authorized follow-up attempts used fictional sources only, with zero
automatic retries. Nine attempts returned valid structures. Two initial attempts
returned provider HTTP 429, for the long Vietnamese and unrelated Vietnamese cases.
Both were subsequently checked in individually authorized follow-up calls.

| Case | Observed result |
| --- | --- |
| Short English week | 16-character summary, two questions of 51 and 49 characters, one correct supporting date. Grounded on review. |
| Short Vietnamese week | 10-character summary, two questions of 35 and 54 characters, one correct supporting date. Grounded on review. |
| English-source Q&A in Vietnamese | 20-character answer naming Alex, correct supporting date. Grounded on review. |
| Vietnamese-source Q&A in English | 29-character answer naming Alex, correct supporting date. Grounded on review with supplied excerpts. |
| Missing price | Existing English insufficient-evidence response, empty dates and no estimated price. |
| Unrelated Vietnamese question | Existing Vietnamese insufficient-evidence response, empty dates and no general-knowledge answer. |
| Long English week | Initial 465-character result invented Thursday. A 463-character follow-up removed that weekday but conflated the notebook returned to Linh with the list left for the librarian. Both fail factual review. |
| Long Vietnamese week | Follow-up summary was 295 characters with questions of 70 and 84 characters and valid dates. It retained Linh correctly but described an assigned presentation role as preparation. This remains a factual overstatement requiring review. |

The final reflection prompt explicitly checks object/recipient pairings and
assignment versus completion. Its hash is
`f65c1170e825c8eea53733aba77655f1eb3271494b296a39c0a6a46ba1497b9a`.
The Q&A prompt hash is
`5d3cbf592f2d21a8e40ea48282fa1129783b601b8a9a59c839b39db32739dae9`.
The Q&A prompt was unchanged during these eleven attempts. The final reflection
refinement has offline regression coverage, with live re-verification pending.
Long-week factual acceptance remains open. A schema-valid response with valid
source dates can still misstate an event.

Reports and separate semantic reviews are retained in the ignored local folder
`external_api_tests/test-local-data/grounding/`, using the prefix
`concise-20261211-`. Each report records its own model, prompt/fixture/input hashes,
outputs, output character counts and attempt ledger. The separate reviews compare
actual wording with source content. Keep historical reports intact when refining
prompts. A new live run spends additional quota and needs its own authorized budget.

Run the following from `src/backend` with a dedicated disposable
`TEST_DATABASE_URL` configured privately. All provider completions in pytest are
fakes, and external provider HTTP is blocked.

```sh
python -m pytest tests/test_journal_grounding_evaluation.py tests/test_journal_grounding_api.py tests/test_weekly_reflection_generator.py tests/test_weekly_reflections_api.py tests/test_weekly_reflection_provider.py tests/test_journal_qa_service.py tests/test_journal_qa_api.py -q
```

The regression cases cover exact provider input, Unicode, valid source dates,
exactly two distinct questions, empty weeks, missing evidence, saved-result
round trips, owner isolation and source/session races. Reference examples meet
the shorter targets while existing longer schema-valid responses remain accepted.

Focused verification completed with **196 backend tests passing** against
disposable PostgreSQL and mocked providers. The evaluator remains offline by
default. Whitespace checks passed. Live findings above have separate semantic
review records and retain their stated acceptance limits.
