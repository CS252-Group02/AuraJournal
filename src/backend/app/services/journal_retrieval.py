"""Local, bounded, owner-scoped lexical retrieval. No external service calls."""
from dataclasses import dataclass
from datetime import date, timedelta
import json
import re
import unicodedata
from uuid import UUID

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.models import JournalEntry, ReflectionChatSource
from app.schemas.journal_qa import (
    JournalQASource, MAX_EXCERPT_CHARS, MAX_QA_CONTEXT_CHARS, MAX_QA_SOURCES,
)

STOP_WORDS = set("""a an the i me my myself we our you your it its this that these
those is are was were be been am do does did have has had can could would should
will shall what when where why how which who whom about of on in at to for from
with and or but as by tell please journal journals entry entries happen happened
remember recorded toi minh ban cua chung ta va hay la co khong da dang se duoc bi
thi ma ve voi cho tu tai o trong tren den mot nhung cac nay do gi nao dau khi hom
qua nhat ky xin hay ke lai biet the nao lam toi cung nhieu rat
""".split())
DATE_PATTERN = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
DATE_RANGE_PATTERN = re.compile(r"\b(\d{4}-\d{2}-\d{2})\s+(?:to|đến)\s+(\d{4}-\d{2}-\d{2})\b", re.IGNORECASE)
WORD_PATTERN = re.compile(r"[^\W_]+", re.UNICODE)
LAST_WEEK_PATTERN = re.compile(r'\b(?:last week|tuan truoc|tuần trước)\b', re.IGNORECASE)
TOPIC_VARIANTS = (('run', 'ran', 'running', 'runs'), ('noodle', 'noodles', 'mi'))
TOPIC_FILLERS = {'tao', 'tui', 'to', 'ko', 'hong', 'chua'}


def fold_text(text: str) -> str:
    text = text.replace("\u0111", "d").replace("\u0110", "D")
    return "".join(char for char in unicodedata.normalize("NFD", text)
                   if unicodedata.category(char) != "Mn").lower()


def contains_phrase(text: str, phrase: str) -> bool:
    folded = ' '.join(fold_text(text).split())
    query = ' '.join(fold_text(phrase).split())
    return bool(query and re.search(rf'(?<!\w){re.escape(query)}(?!\w)', folded))


def _translation_table():
    source, target = [], []
    for codepoint in [*range(0x00C0, 0x0180), *range(0x1E00, 0x1F00)]:
        char = chr(codepoint)
        folded = fold_text(char)
        if len(folded) == 1 and folded.isascii() and folded.isalpha() and folded != char:
            source.append(char)
            target.append(folded)
    source.extend(chr(codepoint) for codepoint in range(0x0300, 0x0370))
    return "".join(source), "".join(target)


FOLD_FROM, FOLD_TO = _translation_table()


@dataclass(frozen=True, repr=False)
class RetrievedJournals:
    sources: list[JournalQASource]
    snapshot: tuple


@dataclass(frozen=True, repr=False)
class ReflectionJournalContext:
    sources: list[JournalQASource]
    versions: dict[UUID, tuple[date, int]]
    limited: bool = False


def _excerpt(content: str, terms: list[str], maximum: int) -> str:
    folded, positions = [], []
    for position, char in enumerate(content):
        for normalized in fold_text(char):
            folded.append(normalized)
            positions.append(position)
    match = next((match for match in WORD_PATTERN.finditer("".join(folded))
                  if match.group() in terms), None)
    anchor = positions[match.start()] if match else len(content) - len(content.lstrip())
    anchor_end = positions[match.end() - 1] + 1 if match else anchor
    while anchor_end < len(content) and unicodedata.category(content[anchor_end]) == "Mn":
        anchor_end += 1
    if anchor_end - anchor > maximum:
        return ""
    padding = min(maximum // 3, maximum - (anchor_end - anchor))
    start = min(max(0, anchor - padding), max(0, len(content) - maximum))
    return content[start:start + maximum].strip()


def _lexical_matches(question: str, *, topic_lookup: bool = False):
    literal = unicodedata.normalize('NFC', DATE_PATTERN.sub(' ', question).casefold())
    stop_words = STOP_WORDS | TOPIC_FILLERS if topic_lookup else STOP_WORDS
    aliases = {term: group for group in TOPIC_VARIANTS for term in group} if topic_lookup else {}
    folded = func.lower(func.translate(JournalEntry.content, FOLD_FROM, FOLD_TO))
    exact = func.lower(func.normalize(JournalEntry.content))
    groups = {}
    for word in WORD_PATTERN.findall(literal if topic_lookup else fold_text(literal)):
        term = fold_text(word)
        if len(term) <= 1 or term in stop_words:
            continue
        variants = aliases.get(term)
        preserve_accents = topic_lookup and variants is None and word != term
        group = variants or (word if preserve_accents else term,)
        groups[(group, preserve_accents)] = None
        if len(groups) == 12:
            break
    conditions = [(exact if preserve_accents else folded).op('~')(
        r'(^|[^[:alnum:]])(' + '|'.join(map(re.escape, group)) + r')([^[:alnum:]]|$)'
    ) for group, preserve_accents in groups]
    excerpt_terms = list(dict.fromkeys(fold_text(term) for group, _ in groups for term in group))
    ordering = [JournalEntry.journal_date.desc(), JournalEntry.created_at.desc(), JournalEntry.id.desc()]
    if conditions:
        ordering.insert(0, sum(case((condition, 1), else_=0) for condition in conditions).desc())
    return excerpt_terms, conditions, ordering


def _bounded_excerpts(rows, terms: list[str], question: str):
    sources, included_rows = [], []
    for row in rows:
        maximum = MAX_EXCERPT_CHARS
        while maximum:
            content = _excerpt(row.content, terms, maximum)
            if not content:
                break
            source = {"id": str(row.id), "journal_date": row.journal_date.isoformat(), "content": content}
            size = len(json.dumps({"question": question, "entries": [*sources, source]}, ensure_ascii=False))
            if size <= MAX_QA_CONTEXT_CHARS:
                sources.append(source)
                included_rows.append(row)
                break
            maximum //= 2
    return sources, included_rows


def retrieve_journals(session: Session, user_id: UUID, question: str) -> RetrievedJournals:
    try:
        dates = [date.fromisoformat(value) for value in dict.fromkeys(DATE_PATTERN.findall(question))]
    except ValueError:
        return RetrievedJournals([], ())
    terms, conditions, ordering = _lexical_matches(question)
    if not terms and not dates:
        return RetrievedJournals([], ())
    date_or_term_match = JournalEntry.journal_date.in_(dates) if dates else or_(*conditions)
    query = select(JournalEntry.id, JournalEntry.journal_date, JournalEntry.content).where(
        JournalEntry.user_id == user_id, date_or_term_match,
    )
    rows = session.execute(query.order_by(*ordering).limit(MAX_QA_SOURCES)).all()
    sources, included_rows = _bounded_excerpts(rows, terms, question)
    return RetrievedJournals(sources, tuple((row.id, row.journal_date, row.content) for row in included_rows))


def retrieve_reflection_journals(session: Session, owner: UUID, message: str, *,
                                previous_user_message: str | None = None, topic: str | None = None,
                                translated_topic: str = '',
                                last_week: tuple[date, date] | None = None,
                                random_entry: bool = False) -> ReflectionJournalContext:
    date_filters = []
    try:
        for match in DATE_RANGE_PATTERN.finditer(message):
            start, end = map(date.fromisoformat, match.groups())
            if start > end:
                return ReflectionJournalContext([], {})
            date_filters.append(JournalEntry.journal_date.between(start, end))
        for value in dict.fromkeys(DATE_PATTERN.findall(DATE_RANGE_PATTERN.sub(' ', message))):
            date_filters.append(JournalEntry.journal_date == date.fromisoformat(value))
    except ValueError:
        return ReflectionJournalContext([], {})

    if last_week and not date_filters:
        date_filters.append(JournalEntry.journal_date.between(*last_week))
    search_text = (LAST_WEEK_PATTERN.sub(' ', topic) if topic is not None
                   else DATE_RANGE_PATTERN.sub(' ', message))
    if previous_user_message and not date_filters:
        previous_text = DATE_PATTERN.sub(' ', DATE_RANGE_PATTERN.sub(' ', previous_user_message)).strip()
        if previous_text:
            search_text = f'{search_text}\n{previous_text}'
    terms, matches, ordering = _lexical_matches(search_text, topic_lookup=topic is not None)
    if not (date_filters or matches or random_entry):
        return ReflectionJournalContext([], {})
    filters = [or_(*date_filters)] if date_filters else []
    if topic is not None and matches:
        alternatives = [and_(*matches)]
        if translated_topic:
            translated_terms, translated_matches, _ = _lexical_matches(translated_topic, topic_lookup=True)
            if translated_matches:
                alternatives.append(and_(*translated_matches))
                terms = list(dict.fromkeys([*terms, *translated_terms]))
                # Both independently matched topic forms have equal priority.
                ordering = ordering[1:]
        filters.append(or_(*alternatives))
    elif not date_filters and matches:
        filters.append(or_(*matches))
    scan_limit = 1 if random_entry else MAX_QA_SOURCES + (topic is not None)
    if random_entry:
        ordering = [func.random()]
    rows = session.execute(select(
        JournalEntry.id, JournalEntry.journal_date, JournalEntry.content, JournalEntry.content_version,
    ).where(JournalEntry.user_id == owner, *filters).order_by(*ordering).limit(scan_limit)).all()
    sources, included_rows = _bounded_excerpts(rows[:MAX_QA_SOURCES], terms, message)
    return ReflectionJournalContext(sources, {row.id: (row.journal_date, row.content_version) for row in included_rows},
                                    limited=len(rows) > len(included_rows))


def previous_calendar_week(message: str, today: date) -> tuple[date, date] | None:
    if not LAST_WEEK_PATTERN.search(fold_text(message)):
        return None
    monday = today - timedelta(days=today.weekday())
    return monday - timedelta(days=7), monday - timedelta(days=1)


def retrieve_referenced_journals(session: Session, owner: UUID, message_id: UUID,
                                 question: str) -> ReflectionJournalContext:
    entry = JournalEntry
    source = ReflectionChatSource
    rows = session.execute(select(entry.id, entry.journal_date, entry.content, entry.content_version)
                           .join(source, source.entry_id == entry.id)
                           .where(source.message_id == message_id, entry.user_id == owner,
                                  entry.content_version == source.content_version, entry.journal_date == source.journal_date)
                           .order_by(entry.journal_date.desc(), entry.id).limit(MAX_QA_SOURCES)).all()
    terms, _, _ = _lexical_matches(question)
    excerpts, included = _bounded_excerpts(rows, terms, question)
    return ReflectionJournalContext(excerpts, {row.id: (row.journal_date, row.content_version) for row in included},
                                    limited=len(included) < len(rows))


def lock_reflection_sources(session: Session, owner: UUID, context: ReflectionJournalContext) -> bool:
    if not context.versions:
        return True
    rows = session.execute(select(JournalEntry.id, JournalEntry.journal_date, JournalEntry.content_version).where(
        JournalEntry.user_id == owner, JournalEntry.id.in_(context.versions),
    ).order_by(JournalEntry.id).with_for_update(read=True)).all()
    return {row.id: (row.journal_date, row.content_version) for row in rows} == context.versions


def sources_unchanged(session: Session, user_id: UUID, context: RetrievedJournals) -> bool:
    ids = [row[0] for row in context.snapshot]
    if not ids:
        return True
    rows = session.execute(select(JournalEntry.id, JournalEntry.journal_date, JournalEntry.content).where(
        JournalEntry.user_id == user_id, JournalEntry.id.in_(ids),
    )).all()
    return {row.id: (row.journal_date, row.content) for row in rows} == {
        identifier: (day, content) for identifier, day, content in context.snapshot
    }


def scoped_journals(session, owner, scope, message):
    """Immutable scope always takes precedence over model-selected search dates."""
    kind, key = scope.split(':', 1)
    query = select(JournalEntry.id, JournalEntry.journal_date, JournalEntry.content, JournalEntry.content_version).where(JournalEntry.user_id == owner)
    if kind == 'entry':
        query = query.where(JournalEntry.id == UUID(key))
    else:
        start = date.fromisoformat(key)
        query = query.where(JournalEntry.journal_date.between(start, start + timedelta(days=6 if kind == 'week' else 0)))
    rows = session.execute(query.order_by(JournalEntry.journal_date, JournalEntry.created_at, JournalEntry.id).limit(MAX_QA_SOURCES + 1)).all()
    sources, included = _bounded_excerpts(rows[:MAX_QA_SOURCES], [], message)
    return ReflectionJournalContext(sources, {r.id: (r.journal_date, r.content_version) for r in included}, limited=len(rows) > len(included))
