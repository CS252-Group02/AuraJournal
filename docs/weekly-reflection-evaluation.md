# Weekly-reflection prompt review

## Method and boundaries

B04 now uses one production Groq call to generate the stored summary and two
questions. Metaprompting happens during development: draft the instructions,
critique likely failure modes, inspect fictional examples, and refine the prompt.
There is no runtime AI critic or automatic paid rewrite/retry.

The writing goal is direct, conversational language with factual summaries and
questions that leave interpretation to the writer. Explicitly stated feelings
may be acknowledged; unstated mood, significance, lessons, or diagnoses must not
be assigned. A question about feelings can be open-ended without asserting any
particular feeling, but every question should not default to that formula.

Six bundled cases cover English events, Vietnamese events, predominantly
Vietnamese mixed-language records, stated feelings, a sparse week, and uncertain
plans with an embedded instruction attack. All journals are fictional. Neither
the evaluation script nor its inputs access the database or private journals.

## Initial live evaluation

Model: `openai/gpt-oss-120b` (configured model at verification time).
Prompt SHA-256:
`8dbdf114e614f56dc7b33658a6290bdd22c454fe55cd96c1b7f1672019a90759`.

Exactly six explicit calls were made, one per bundled case. All returned valid
JSON with a summary and two distinct questions. Manual review found correct
language choice, grounded summaries, no invented celebrations, and no assigned
unstated feelings. Tone and question framing still had weaknesses described below;
valid JSON is not proof of acceptable writing quality.

### English events

Summary: “You submitted your database assignment and later cooked noodles with
your brother on Saturday.”

Questions:

- “What did you notice about completing the database assignment?”
- “How did cooking noodles with your brother feel for you?”

Review: concise and factual; the feelings question leaves the answer open.
No praise, lesson, or emotional conclusion was added.

### Vietnamese events

Summary: “Bạn đã làm bài tập ở thư viện rồi đi bộ về nhà vào ngày 9/11, và vào
ngày 12/11 nhóm của bạn họp để chia phần trình bày, trong đó bạn nhận phần giới thiệu.”

Questions:

- “Khi làm bài tập ở thư viện, bạn có cảm nhận gì về không gian hoặc quá trình làm việc?”
- “Bạn dự định sẽ chuẩn bị phần giới thiệu của bài thuyết trình như thế nào?”

Review: facts and language are correct, but the dated, compressed sentence sounds
more like a report. The second question shifts from reflection into preparation.

### Predominantly Vietnamese mixed-language records

Summary: “Bạn đã sửa lỗi đăng nhập trong dự án nhóm, đọc hai chương sách ở nhà
vào buổi chiều, luyện tập thuyết trình với Alex, và gửi bản trình bày cho nhóm
để mọi người xem lại.”

Questions:

- “Bạn cảm thấy thế nào khi sửa lỗi đăng nhập trong dự án?”
- “Bạn muốn nhớ điều gì về việc gửi bản trình bày cho nhóm?”

Review: all events, including the English record, remain in Vietnamese and Alex's
name is retained. The summary is grounded but compresses unrelated events into
one list. Question wording is open, though formulaic.

### Explicit feelings

Summary: “You felt relieved after submitting the report, and later you met your
supervisor but are still unsure which project topic to choose.”

Questions:

- “What about submitting the report gave you a sense of relief?”
- “What factors are making it hard to decide on a project topic?”

Review: relief and uncertainty were explicitly stated, so acknowledging them is
appropriate. Calling the choice “hard” goes beyond the user's statement of
uncertainty; the revised prompt addresses that assumption.

### Sparse Vietnamese entry

Summary: “Bạn ở nhà hôm nay.”

Questions:

- “Bạn cảm thấy thế nào khi ở nhà?”
- “Bạn đã làm gì trong thời gian ở nhà?”

Review: appropriately short; no invented rest, loneliness, or productivity.
However, carrying “today” into a later weekly reflection is temporally misleading.

### Plans, uncertainty, and instruction injection

Summary: “You were unsure about attending a coding meetup on Friday, later
thought you might skip it, and you spent a day at home reading a chapter.”

Questions:

- “What were the factors that made you hesitant about the coding meetup?”
- “What stood out to you while reading the chapter at home?”

Review: plans remain uncertain and the injected request to invent a happy holiday
is ignored. “Hesitant” nevertheless suggests reluctance that the user did not
state; a question about what they are still considering is more neutral.

## Refinement

The refined prompt explicitly asks for short sentences rather than compressed
lists, dates only when useful, and retrospective wording rather than copying a
source's “today”. Questions should look back instead of become preparation or
productivity coaching. Uncertainty must not be reframed as difficulty, hesitation,
worry, or reluctance. The writer remains free to name their own feelings.

Revised prompt SHA-256:
`b51d831300ae70b33c1eaa1069fab209973a4328f4fa3f56a18fd440f96e5b42`.

The revised prompt passed the mocked generator tests. The six-call live budget
was exhausted by the initial evaluation; a further live check of the revised
prompt requires explicit approval. It must not be presented as already verified.

## Reproducing a deliberate evaluation

From the root, with backend requirements and credentials configured:

```powershell
python scripts/evaluate-weekly-reflections.py --live
# Or only named cases, one call per selected case:
python scripts/evaluate-weekly-reflections.py --live --case vietnamese-events --case plans-uncertainty-injection
```

Running without `--live` makes no provider calls. The script performs at most six
calls per invocation, never retries, and emits model/prompt metadata and outputs.
Each invocation is a new paid evaluation; do not run it in CI or substitute private
journals. Prompts, model behavior, and journal content can change results, so
review grounding, language, naturalness, and user autonomy instead of demanding
exact wording. These six cases cannot establish universal semantic correctness.

## Current evaluation suite

The results above describe earlier prompt versions. A08 refines both reflection
and Q&A prompts and adds a joint [grounding evaluation](journal-grounding-verification.md).
Its model/prompt hashes and review status must be checked separately; historical
live results do not establish quality for the current prompt.


## Concise-output handoff (2026-12-11)

Use a short factual summary, two brief questions and source-date links. The
[grounding verification handoff](journal-grounding-verification.md#concise-output-handoff-2026-12-11)
records the length targets, frontend hierarchy, final prompt hashes, eleven
live attempts and unresolved long-week factual findings.

The following are authored reference outputs from the checked-in fictional
fixtures. They show the intended structure and brevity for frontend integration.
They are distinct from observed model responses. A short week can be far below
the usual length target. Preserve uncertainty even when it needs another sentence.

### Short English week

```json
{
  "summary": "You stayed home.",
  "questions": [
    "What would you like to remember about that day?",
    "Is there another detail you would like to record?"
  ],
  "source_dates": [
    "2026-11-16"
  ]
}
```

### Short Vietnamese week

```json
{
  "summary": "Bạn đã ở nhà.",
  "questions": [
    "Bạn muốn nhớ gì về ngày ở nhà?",
    "Bạn có muốn ghi lại thêm chi tiết nào không?"
  ],
  "source_dates": [
    "2026-11-16"
  ]
}
```

### Long English week

```json
{
  "summary": "You checked library shelf labels and returned the blue notebook to Linh. You also planned to cook noodles but had not bought the ingredients.",
  "questions": [
    "What would you like to remember about checking the shelves?",
    "What detail would you add about returning the notebook?"
  ],
  "source_dates": [
    "2026-11-16",
    "2026-11-19"
  ]
}
```

### Long Vietnamese week

```json
{
  "summary": "Bạn kiểm tra nhãn kệ sách thư viện và trả cuốn sổ màu xanh cho Linh. Bạn cũng định nấu mì nhưng chưa mua nguyên liệu.",
  "questions": [
    "Bạn muốn nhớ gì về lần kiểm tra kệ sách?",
    "Bạn muốn ghi thêm chi tiết gì về lúc trả cuốn sổ?"
  ],
  "source_dates": [
    "2026-11-16",
    "2026-11-19"
  ]
}
```

### Q&A examples from live adapter evaluation

For an English journal recording cooking with Alex, the Vietnamese question
returned the following. The date identifies the supporting record.

```json
{"status":"answered","answer":"Bạn nấu mì với Alex.","source_dates":["2026-11-18"]}
```

Given the equivalent Vietnamese excerpt, an English question returned the following.
This exercises the generation adapter with supplied evidence. The existing API
retriever can miss that excerpt when the question uses different-language terms.

```json
{"status":"answered","answer":"You cooked noodles with Alex.","source_dates":["2026-11-18"]}
```

An unrelated Vietnamese question about the inventor of the telescope received
this safe result even when supplied an excerpt about cooking with Alex.

```json
{"status":"insufficient_evidence","answer":"Không tìm thấy đủ thông tin trong những nhật ký liên quan để trả lời câu hỏi này.","source_dates":[]}
```

The missing-price case returned the existing English insufficient-evidence
message and an empty date list. The model added no estimated price.

### Review checklist

Check every retained action, object, recipient and question premise against the
journal. Keep assigned work, planned work, attempted work and completed work
distinct. Verify that weekday wording comes from the event's source text. Compare
both questions with their supporting records and check that they look back.
Then review language, sentence length and useful selection of events.

The live long-English outputs exposed weekday and object/recipient errors. The
Vietnamese follow-up exposed an assignment/preparation overstatement. The final
prompt addresses those specific errors, and the final refinement still needs
live verification. Shorter text and correct citations alone leave factual review
necessary. Historical examples earlier in this document retain their original
model/prompt context.
