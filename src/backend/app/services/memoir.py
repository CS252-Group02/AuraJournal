from __future__ import annotations

from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
import hashlib
import json
import math
import re
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import JournalEntry, MemoirChapterTitles, MemoirTitle
from app.models.journal_entry import PRIMARY_CATEGORIES
from app.schemas.memoir import RecapData
from app.services.journal_images import has_owned_image_reference
from app.services.memoir_chapter_titles import (
    CHAPTER_PREFIX_RE,
    MAX_CHAPTER_TITLE_LENGTH,
    ChapterDigest,
    ChapterHighlight,
    validate_chapter_titles_for_ids,
)
from app.services.memoir_segmentation import (
    JournalEntry as SegmentationEntry,
    classify_and_cluster_arc,
    split_into_context_segments,
)
from app.services.recap_annual import _archetype, _longest_streak, _peak_time_labels, category_distribution


MONTHS = (
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)
CATEGORY_SCENE = {"personal": "reflection", "study": "study", "work": "craft", "habits": "ritual", "other": "wandering"}
CATEGORY_ORDER = PRIMARY_CATEGORIES + ("uncategorized",)
CATEGORY_DISPLAY = {
    "personal": ("Personal", "#d5a349", "reflection"), "study": ("Study", "#4e7d8a", "study"),
    "work": ("Work", "#2f5640", "craft"), "habits": ("Habits", "#c66f4b", "ritual"),
    "other": ("Other", "#7d7396", "wandering"), "uncategorized": ("Uncategorized", "#9a8f7e", "wandering"),
}
CHAPTER_NAMES = {
    "personal": "Personal Pages", "study": "The Study Season", "work": "The Workbench",
    "habits": "The Steady Ritual", "other": "The Wandering Trail", "uncategorized": "Unsorted Pages",
}
THEMES = (
    ("frost", ("#dce8ef", "#8faec0", "#3a5c72")),
    ("spring", ("#dfebe0", "#7ba688", "#2f573d")),
    ("summer", ("#f8eccb", "#e3a94b", "#8a5a18")),
    ("amber", ("#f3dfd0", "#d4845a", "#7f4024")),
    ("twilight", ("#e4e1ef", "#8a85b0", "#3c3963")),
)
ROMAN = ("I", "II", "III", "IV", "V")
RHYTHM_ORDER = ("Dawn", "Midday", "Dusk", "Night")
STOPWORDS = {
    "about", "after", "again", "also", "and", "are", "because", "been", "before",
    "being", "but", "can", "could", "did", "for", "from", "had", "has", "have",
    "her", "here", "him", "his", "how", "into", "its", "just", "like", "more",
    "most", "not", "now", "our", "out", "over", "really", "she", "should", "some",
    "than", "that", "the", "their", "them", "then", "there", "these", "they", "this",
    "through", "too", "was", "were", "what", "when", "where", "which", "while", "who",
    "will", "with", "would", "you", "your",
}
FALLBACK_GENERIC_WORDS = STOPWORDS | {
    "chapter", "chapters", "day", "days", "entry", "entries", "felt", "feeling",
    "journal", "kept", "made", "make", "moment", "moments", "much", "need",
    "note", "notes", "page", "pages", "private", "still", "thing", "things",
    "thought", "thoughts", "time", "today", "untitled", "very", "week", "went",
    "work", "wrote", "year",
}
GENERIC_TITLE_RE = re.compile(
    r"^(?:untitled(?:\s+moment)?|moment|entry|journal|note|page|day|test)(?:\s+#?\d+)?$",
    re.IGNORECASE,
)


def _category_group(category: str | None) -> str:
    return category if category in CATEGORY_ORDER[:-1] else "uncategorized"


def _stable_embedding(content: str, category: str | None) -> list[float]:
    """Build stable token features for change-point scoring without an ML model."""
    vector = [0.0] * 64
    words = re.findall(r"[a-z0-9']+", content.lower())
    if category:
        words.append(category)
    for word in words:
        if word in STOPWORDS or len(word) < 3:
            continue
        digest = hashlib.blake2b(word.encode("utf-8"), digest_size=8).digest()
        bucket = int.from_bytes(digest[:4], "big") % len(vector)
        vector[bucket] += 1.0 if digest[4] & 1 else -1.0
    return vector


def _mood_label(entry: JournalEntry) -> str:
    mood = entry.mood_record
    if mood is None:
        return "Unrecorded"
    if mood.valence >= 0.35:
        return "Hopeful"
    if mood.valence <= -0.35:
        return "Heavy"
    return "Steady"


def _dominant_mood(entries: list[JournalEntry]) -> str:
    recorded = [_mood_label(entry) for entry in entries if entry.mood_record is not None]
    if not recorded:
        return "Unrecorded"
    counts = Counter(recorded)
    order = ("Hopeful", "Steady", "Heavy")
    return max(order, key=lambda mood: (counts[mood], -order.index(mood)))


def _short_title(entry: JournalEntry) -> str:
    if entry.title and entry.title.strip():
        return entry.title.strip()[:64]
    first_line = next((line.strip() for line in entry.content.splitlines() if line.strip()), "Untitled moment")
    return first_line[:64]


def _story_date(entry: JournalEntry) -> str:
    return entry.journal_date.strftime("%b %d")


def _story_excerpt(content: str, limit: int = 160) -> str:
    clean = " ".join(content.split())
    return clean[:limit] + ("…" if len(clean) > limit else "")


def _verified_image_url(entry: JournalEntry, image_storage) -> str | None:
    image = entry.image
    if image is None or not has_owned_image_reference(image):
        return None
    if image_storage is not None and not image_storage.exists(image.image_url):
        return None
    return f"/api/entries/{entry.id}/pixel-art/content"


def _side_story(entry: JournalEntry, score: float, index: int, total: int, clustered: bool, image_url: str | None = None) -> dict:
    ring_index = index // 8
    ring_position = index % 8
    ring_count = min(8, total - ring_index * 8)
    angle = -math.pi / 2 + ring_position * 2 * math.pi / ring_count
    radius = min(180, 100 + total * 10) + ring_index * 100
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", entry.content) if part.strip()]
    return {
        "id": str(entry.id),
        "date": _story_date(entry),
        "title": _short_title(entry),
        "excerpt": _story_excerpt(entry.content),
        "fullText": paragraphs or [entry.content],
        "mood": _mood_label(entry),
        "imageUrl": image_url,
        "sceneType": CATEGORY_SCENE.get(entry.category, "wandering"),
        "keepsakeScore": score,
        "hasVoice": False,
        "dx": round(math.cos(angle) * radius),
        "dy": round(math.sin(angle) * radius),
        "clustered": clustered,
    }


def _date_range(entries: list[JournalEntry]) -> str:
    start, end = entries[0].journal_date, entries[-1].journal_date
    if start == end:
        return start.strftime("%b %d")
    return f"{start.strftime('%b %d')} – {end.strftime('%b %d')}"


def _chapter_theme(month: int) -> tuple[str, tuple[str, str, str]]:
    if month <= 2:
        index = 0
    elif month <= 5:
        index = 1
    elif month <= 8:
        index = 2
    elif month <= 10:
        index = 3
    else:
        index = 4
    return THEMES[index]


def _chapter_category(entries: list[JournalEntry]) -> str:
    counts = Counter(_category_group(entry.category) for entry in entries)
    return max(CATEGORY_ORDER, key=lambda category: (counts[category], -CATEGORY_ORDER.index(category)))


def _arc_positions(count: int, chapter_index: int) -> list[tuple[float, float]]:
    if count == 1:
        return [(600.0, 310.0)]
    points = []
    for index in range(count):
        progress = index / (count - 1)
        x = 116 + progress * 968
        y = 310 + math.sin(progress * math.pi * 2 + chapter_index * 0.62) * (118 if index % 2 == 0 else 84)
        points.append((round(x, 1), round(y, 1)))
    return points


def _path_for_points(points: list[tuple[float, float]]) -> str:
    if not points:
        return ""
    if len(points) == 1:
        # A move-only SVG path has zero length. Give Lumi a short approach.
        x, y = points[0]
        return f"M {x + 180} {y + 90} Q {x + 60} {y + 105} {x} {y}"
    path = f"M {points[0][0]} {points[0][1]}"
    for left, right in zip(points, points[1:]):
        middle_x = (left[0] + right[0]) / 2
        bend = 42 if right[1] >= left[1] else -42
        path += f" C {middle_x - 70:.1f} {left[1] + bend:.1f}, {middle_x + 70:.1f} {right[1] - bend:.1f}, {right[0]} {right[1]}"
    return path


def _clamp_chapter_title(raw: str) -> str:
    cleaned = " ".join(raw.split()).strip(" \"'“”‘’")
    cleaned = CHAPTER_PREFIX_RE.sub("", cleaned).strip()
    if len(cleaned) <= MAX_CHAPTER_TITLE_LENGTH:
        return cleaned
    trimmed = cleaned[: MAX_CHAPTER_TITLE_LENGTH - 1].rsplit(" ", 1)[0].rstrip(" ,;:-–—")
    if len(trimmed) < 8:
        trimmed = cleaned[: MAX_CHAPTER_TITLE_LENGTH - 1].rstrip()
    return f"{trimmed}…"


def _chapter_keywords_by_group(chapter_entry_groups: list[list[JournalEntry]]) -> list[list[str]]:
    """Extract distinctive per-chapter keywords using cross-chapter TF-ICF."""
    counters: list[Counter[str]] = []
    doc_freq: Counter[str] = Counter()
    for entries in chapter_entry_groups:
        counts: Counter[str] = Counter()
        for entry in entries:
            text = f"{entry.title or ''} {entry.content}"
            for token in re.findall(r"[^\W\d_]{3,}", text.casefold()):
                if token in FALLBACK_GENERIC_WORDS:
                    continue
                counts[token] += 1
        counters.append(counts)
        for token in counts:
            doc_freq[token] += 1

    total_chapters = max(1, len(chapter_entry_groups))
    ranked_per_chapter: list[list[str]] = []
    for counts in counters:
        scored = sorted(
            counts.items(),
            key=lambda item: (
                -(item[1] * (1.0 + math.log((1.0 + total_chapters) / (1.0 + doc_freq[item[0]])))),
                -item[1],
                item[0],
            ),
        )
        ranked_per_chapter.append([word for word, _ in scored[:6]])
    return ranked_per_chapter


def _fallback_chapter_title(
    chapter_index: int,
    chapter_entries: list[JournalEntry],
    arcs: list[dict],
    category: str,
    keywords: list[str],
    used_titles: set[str],
) -> str:
    """Create a meaningful, unique fallback chapter title grounded in entries."""
    by_id = {str(entry.id): entry for entry in chapter_entries}
    candidates: list[str] = []

    hero_arcs = sorted(
        arcs,
        key=lambda arc: (arc["heroStory"]["keepsakeScore"], arc["totalEntries"], -arc["index"]),
        reverse=True,
    )
    for arc in hero_arcs:
        entry = by_id.get(arc["heroStory"]["id"])
        explicit_title = entry.title.strip() if entry and entry.title else ""
        if explicit_title and not GENERIC_TITLE_RE.match(explicit_title):
            candidates.append(explicit_title)

    start_month = MONTHS[chapter_entries[0].journal_date.month - 1]
    end_month = MONTHS[chapter_entries[-1].journal_date.month - 1]
    month_span = start_month if start_month == end_month else f"{start_month[:3]}–{end_month[:3]}"
    category_name = CATEGORY_DISPLAY[category][0]

    if len(keywords) >= 2:
        pair = f"{keywords[0].title()} & {keywords[1].title()}"
        candidates.append(pair)
        candidates.append(f"{start_month}: {pair}")
    elif len(keywords) == 1:
        candidates.append(f"{start_month} {keywords[0].title()} Notes")
        candidates.append(f"Pages of {keywords[0].title()}")

    candidates.append(f"{month_span} {category_name} Pages")
    candidates.append(f"{start_month} · {CHAPTER_NAMES[category]}")
    candidates.append(CHAPTER_NAMES[category])
    candidates.append(f"{CHAPTER_NAMES[category]} ({_date_range(chapter_entries)})")
    candidates.append(f"{CHAPTER_NAMES[category]} {ROMAN[chapter_index]}")

    for candidate in candidates:
        title = _clamp_chapter_title(candidate)
        if len(title) >= 2 and title.casefold() not in used_titles:
            used_titles.add(title.casefold())
            return title

    fallback = _clamp_chapter_title(f"{CHAPTER_NAMES[category]} {ROMAN[chapter_index]}")
    used_titles.add(fallback.casefold())
    return fallback


def chapters_signature(chapter_entry_groups: list[tuple[str, list[JournalEntry]]]) -> str:
    """Deterministic SHA-256 fingerprint of a year's chapter segmentation and entries."""
    payload = [
        {
            "id": chapter_id,
            "entries": [
                [
                    str(entry.id),
                    entry.content_version if entry.content_version is not None else 1,
                    entry.journal_date.isoformat(),
                    (entry.title or "").strip(),
                    entry.category or "",
                    hashlib.blake2b(entry.content.encode("utf-8"), digest_size=8).hexdigest(),
                ]
                for entry in entries
            ],
        }
        for chapter_id, entries in chapter_entry_groups
    ]
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _build_chapter_digests(
    chapters: list[dict],
    chapter_entry_groups: list[tuple[str, list[JournalEntry]]],
    keywords_by_chapter: list[list[str]],
) -> list[ChapterDigest]:
    digests: list[ChapterDigest] = []
    for chapter, (_, chapter_entries), keywords in zip(chapters, chapter_entry_groups, keywords_by_chapter):
        by_id = {str(entry.id): entry for entry in chapter_entries}
        seen_ids: set[str] = set()
        highlights: list[ChapterHighlight] = []

        for arc in chapter["arcs"]:
            hero = arc["heroStory"]
            if hero["id"] in seen_ids:
                continue
            entry = by_id.get(hero["id"])
            if entry is None:
                continue
            seen_ids.add(hero["id"])
            highlights.append(
                ChapterHighlight(
                    date=hero["date"],
                    title=_short_title(entry)[:80],
                    excerpt=_story_excerpt(entry.content, limit=240),
                )
            )
            if len(highlights) >= 8:
                break

        if len(highlights) < 8:
            all_stories = sorted(
                (story for arc in chapter["arcs"] for story in arc["sideStories"]),
                key=lambda story: (story["keepsakeScore"], story["date"], story["id"]),
                reverse=True,
            )
            for story in all_stories:
                if story["id"] in seen_ids:
                    continue
                entry = by_id.get(story["id"])
                if entry is None:
                    continue
                seen_ids.add(story["id"])
                highlights.append(
                    ChapterHighlight(
                        date=story["date"],
                        title=_short_title(entry)[:80],
                        excerpt=_story_excerpt(entry.content, limit=240),
                    )
                )
                if len(highlights) >= 8:
                    break

        digests.append(
            ChapterDigest(
                id=chapter["id"],
                date_range=chapter["dateRange"],
                dominant_category=_chapter_category(chapter_entries),
                dominant_mood=_dominant_mood(chapter_entries),
                entry_count=len(chapter_entries),
                keywords=keywords[:6],
                highlights=highlights,
            )
        )
    return digests


def build_chapter_bundle(
    entries: list[JournalEntry],
    image_storage=None,
) -> tuple[list[dict], list[tuple[str, list[JournalEntry]]], str, list[ChapterDigest]]:
    """Build segmented memoir chapters alongside their signature and bounded AI digests."""
    if not entries:
        return [], [], chapters_signature([]), []
    images = {entry.id: _verified_image_url(entry, image_storage) for entry in entries}
    source = [
        SegmentationEntry(
            id=str(entry.id),
            created_at=datetime.combine(entry.journal_date, time.min),
            title=_short_title(entry),
            text=entry.content,
            mood_valence=entry.mood_record.valence if entry.mood_record else 0.0,
            mood_label=_mood_label(entry),
            embedding=_stable_embedding(entry.content, entry.category),
            entities={entry.category} if entry.category else set(),
            has_photo=images[entry.id] is not None,
            has_voice=False,
            bookmarked=False,
        )
        for entry in entries
    ]
    chapter_groups = split_into_context_segments(source, target_segments=5, min_per_segment=12, window=6)[:5]
    by_id = {str(entry.id): entry for entry in entries}
    raw_entry_groups = [[by_id[item.id] for item in group] for group in chapter_groups]
    keywords_by_chapter = _chapter_keywords_by_group(raw_entry_groups)

    chapters: list[dict] = []
    chapter_entry_groups: list[tuple[str, list[JournalEntry]]] = []
    used_titles: set[str] = set()

    for chapter_index, (group, chapter_entries, keywords) in enumerate(
        zip(chapter_groups, raw_entry_groups, keywords_by_chapter)
    ):
        chapter_id = f"ch{chapter_index + 1}"
        chapter_entry_groups.append((chapter_id, chapter_entries))
        category = _chapter_category(chapter_entries)
        theme, palette = _chapter_theme(chapter_entries[0].journal_date.month)
        arc_count = min(5, len(group))
        minimum = max(1, len(group) // arc_count)
        arc_groups = split_into_context_segments(
            group, target_segments=arc_count, min_per_segment=minimum, window=min(6, len(group))
        )
        positions = _arc_positions(len(arc_groups), chapter_index)
        arcs = []
        for arc_index, arc_group in enumerate(arc_groups):
            arc_entries = [by_id[item.id] for item in arc_group]
            clustered = classify_and_cluster_arc(arc_group)
            score_by_id = {item.id: item.keepsake_score for item in arc_group}
            clustered_by_id = {item["id"]: item["clustered"] for item in clustered["side_stories"]}
            stories = [
                _side_story(
                    entry,
                    score_by_id[str(entry.id)],
                    index,
                    len(arc_entries),
                    clustered_by_id[str(entry.id)],
                    image_url=images[entry.id],
                )
                for index, entry in enumerate(arc_entries)
            ]
            hero = max(stories, key=lambda story: (story["keepsakeScore"], story["date"], story["id"]))
            x, y = positions[arc_index]
            arc_category = _chapter_category(arc_entries)
            arc_category_name = CATEGORY_DISPLAY[arc_category][0]
            arc_range = _date_range(arc_entries)
            featured_title = hero["title"]
            arc_title = featured_title if featured_title != "Untitled moment" else f"{arc_category_name}"
            arcs.append({
                "id": f"ch{chapter_index + 1}-arc{arc_index + 1}",
                "index": arc_index + 1,
                "dateRange": arc_range,
                "title": arc_title,
                "caption": f"{len(arc_entries)} moments · {arc_category_name.lower()}",
                "sceneType": CATEGORY_DISPLAY[arc_category][2],
                "pathT": (arc_index + 1) / max(1, len(arc_groups)),
                "x": x,
                "y": y,
                "cardX": min(1090, max(110, x + (44 if arc_index % 2 else -44))),
                "cardY": min(506, max(112, y + (-92 if arc_index % 2 == 0 else 92))),
                "tiltDeg": (-4, 3, -2, 4, -3)[arc_index % 5],
                "density": clustered["density"],
                "totalEntries": len(arc_entries),
                "imageUrl": hero["imageUrl"] or next((s["imageUrl"] for s in stories if s["imageUrl"]), None),
                "heroStory": hero,
                "sideStories": stories,
            })

        start_month = chapter_entries[0].journal_date.month
        chapter_category_name = CATEGORY_DISPLAY[category][0]
        title = _fallback_chapter_title(
            chapter_index, chapter_entries, arcs, category, keywords, used_titles
        )
        chapters.append({
            "id": chapter_id,
            "roman": ROMAN[chapter_index],
            "title": title,
            "dateRange": _date_range(chapter_entries),
            "entryCount": len(chapter_entries),
            "theme": theme,
            "palette": palette,
            "tags": [chapter_category_name.lower(), MONTHS[start_month - 1].lower(), "journal moments"],
            "pathD": _path_for_points(positions),
            "arcs": arcs,
        })

    signature = chapters_signature(chapter_entry_groups)
    digests = _build_chapter_digests(chapters, chapter_entry_groups, keywords_by_chapter)
    return chapters, chapter_entry_groups, signature, digests


def _build_chapters(entries: list[JournalEntry], image_storage=None) -> list[dict]:
    chapters, _, _, _ = build_chapter_bundle(entries, image_storage)
    return chapters


def _longest_dates(dates: list[date]) -> list[date]:
    if not dates:
        return []
    best_start = current_start = dates[0]
    best_length = current_length = 1
    for previous, current in zip(dates, dates[1:]):
        if current == previous + timedelta(days=1):
            current_length += 1
        else:
            current_start = current
            current_length = 1
        if current_length > best_length:
            best_start, best_length = current_start, current_length
    return [best_start + timedelta(days=offset) for offset in range(best_length)]


def _suggested_titles(year: int, pages: int, archetype: str, category: str, peak_window: str) -> list[str]:
    category_name = CATEGORY_DISPLAY[category][0]
    if not pages:
        return ["A Year of New Pages", "The Blank Page", f"Your {year} Storybook"]
    rhythm = {
        "Quiet night writer": "After Dusk",
        "Early morning scribe": "First Light",
        "Afternoon reflector": "Open Hours",
        "Golden hour keeper": "Golden Hour",
    }.get(peak_window, "Steady Days")
    base = archetype.removeprefix("The ")
    return [
        f"A Year of {category_name}",
        f"The {base} Pages of {year}",
        f"{rhythm} Along the {year} Trail",
    ]


def _build_recap(entries: list[JournalEntry], year: int, tz_offset_minutes: int, chapter_count: int) -> RecapData:
    pages = len(entries)
    words = sum(len(entry.content.split()) for entry in entries)
    dates = sorted({entry.journal_date for entry in entries})
    active_days = len(dates)
    longest, longest_range = _longest_streak(dates)
    longest_dates = _longest_dates(dates)
    monthly_counts = [0] * 12
    for entry in entries:
        monthly_counts[entry.journal_date.month - 1] += 1
    peak_count = max(monthly_counts, default=0)
    peak_index = monthly_counts.index(peak_count) if peak_count else None
    peak_hour, hour_label, peak_window = _peak_time_labels(entries, tz_offset_minutes)
    archetype, archetype_line = _archetype(year, pages, active_days, words, longest, peak_hour, hour_label)

    raw_categories, _, _, _, _, _ = category_distribution(entries)
    categories = [{"id": item["id"], "name": item["name"], "percent": item["percent"], "color": item["color"], "entryCount": item["count"]} for item in raw_categories]
    group_counts = Counter(_category_group(entry.category) for entry in entries)

    rhythm_ranges = (("Dawn", 5, 12), ("Midday", 12, 17), ("Dusk", 17, 20), ("Night", 20, 5))
    rhythm_counts = []
    for label, start, end in rhythm_ranges:
        count = 0
        for entry in entries:
            hour = _local_hour(entry, tz_offset_minutes)
            in_window = start <= hour < end if start < end else hour >= start or hour < end
            count += in_window
        rhythm_counts.append((label, count))
    primary_rhythm = max(rhythm_counts, key=lambda item: (item[1], -RHYTHM_ORDER.index(item[0])))[0] if pages else None
    day_rhythm = [
        {"label": label, "percent": round(100 * count / pages) if pages else 0, "isPrimary": label == primary_rhythm}
        for label, count in rhythm_counts
    ]

    if longest >= 14:
        seal_title = "The Steady Flame"
    elif pages == 0:
        seal_title = "A Fresh Page"
    elif longest >= 7:
        seal_title = "The Lantern Keeper"
    else:
        seal_title = "The First Spark"
    seal_subtitle = f"{longest}-day longest run across {active_days} active days and {pages} journal pages."
    if pages == 0:
        seal_subtitle = f"Your {year} story is ready for its first page."

    peak_month_summary = "No journal pages recorded yet."
    if peak_index is not None:
        peak_month_summary = f"{MONTHS[peak_index]} held the most pages: {peak_count}."
    month_stats = [
        {
            "shortLabel": month[0],
            "month": month,
            "entries": count,
            "isPeak": bool(peak_count and index == peak_index),
        }
        for index, (month, count) in enumerate(zip(MONTHS, monthly_counts))
    ]
    active_order = [key for key in CATEGORY_ORDER if key != "uncategorized" or group_counts[key]]
    category = max(active_order, key=lambda key: (group_counts[key], -active_order.index(key))) if active_order else "personal"
    recommended_titles = _suggested_titles(year, pages, archetype, category, peak_window)

    return RecapData(
        year=year,
        subtitle="Your Year in Pages",
        pagesWritten=pages,
        daysShownUp=active_days,
        totalWords=words,
        yearCoveragePercent=round(active_days / (366 if _is_leap_year(year) else 365) * 100),
        avgWordsPerPage=round(words / pages) if pages else 0,
        activeMonthsCount=sum(1 for count in monthly_counts if count),
        longestStreakDays=longest,
        longestStreakRange=longest_range,
        streakDayLabels=[str(day.day) for day in longest_dates],
        monthlyStats=month_stats,
        peakMonthSummary=peak_month_summary,
        favoriteHour=hour_label,
        favoriteHourSubtitle=peak_window if pages else "Your quiet hour will appear here.",
        dayRhythm=day_rhythm,
        categories=categories,
        persona={
            "archetype": archetype,
            "comment": archetype_line,
            "signatureTrait": "Returns to the page with a steady hand" if pages else "Keeps room for a first page",
        },
        seal={"title": seal_title, "subtitle": seal_subtitle, "badgeEmoji": "🏮"},
        chapterCount=chapter_count,
        recommendedTitles=recommended_titles,
    )


def _is_leap_year(year: int) -> bool:
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)


def _local_hour(entry: JournalEntry, tz_offset_minutes: int) -> int:
    created_at = entry.created_at
    utc_time = created_at.replace(tzinfo=timezone.utc) if created_at.tzinfo is None else created_at.astimezone(timezone.utc)
    return (utc_time + timedelta(minutes=tz_offset_minutes)).hour


def entries_for_year(session: Session, user_id: UUID, year: int) -> list[JournalEntry]:
    return list(session.scalars(
        select(JournalEntry)
        .options(selectinload(JournalEntry.image), selectinload(JournalEntry.mood_record))
        .where(
            JournalEntry.user_id == user_id,
            JournalEntry.journal_date >= date(year, 1, 1),
            JournalEntry.journal_date <= date(year, 12, 31),
        )
        .order_by(JournalEntry.journal_date, JournalEntry.created_at, JournalEntry.id)
    ))


def cached_chapter_titles(
    session: Session,
    user_id: UUID,
    year: int,
    signature: str,
    expected_ids: list[str],
) -> dict[str, str] | None:
    if not expected_ids:
        return None
    cached = session.scalar(select(MemoirChapterTitles).where(
        MemoirChapterTitles.user_id == user_id,
        MemoirChapterTitles.year == year,
    ))
    if cached is None or cached.source != "groq" or cached.chapters_signature != signature:
        return None
    if not isinstance(cached.titles_json, dict):
        return None
    try:
        return validate_chapter_titles_for_ids(
            {"chapters": [{"id": key, "title": value} for key, value in cached.titles_json.items()]},
            expected_ids,
        )
    except Exception:
        return None


def build_memoir(session: Session, user_id: UUID, year: int, tz_offset_minutes: int = 0, image_storage=None) -> dict:
    entries = entries_for_year(session, user_id, year)
    chapters, _, signature, _ = build_chapter_bundle(entries, image_storage)
    expected_ids = [chapter["id"] for chapter in chapters]
    chapter_titles_source = "fallback"
    cached = cached_chapter_titles(session, user_id, year, signature, expected_ids)
    if cached is not None:
        for chapter in chapters:
            chapter["title"] = cached[chapter["id"]]
        chapter_titles_source = "groq"
    saved_title = session.scalar(select(MemoirTitle.title).where(
        MemoirTitle.user_id == user_id,
        MemoirTitle.year == year,
    ))
    return {
        "recap": _build_recap(entries, year, tz_offset_minutes, len(chapters)),
        "chapters": chapters,
        "savedTitle": saved_title,
        "chapterTitlesSource": chapter_titles_source,
    }
