from collections import Counter
from datetime import date, timedelta, timezone
from uuid import UUID

from sqlalchemy import distinct, select
from sqlalchemy.orm import Session

from app.models import AnnualRecapPersona, JournalEntry, JournalImage
from app.models.journal_entry import PRIMARY_CATEGORIES
from app.schemas.recap import AnnualRecapIllustration, AnnualRecapResponse, StreakEvent
from app.services.journal_images import has_owned_image_reference
from app.services.recap_persona import writer_persona_cache_signature


def _format_short_date(day: date) -> str:
    return f"{day.strftime('%b')} {day.day}"


CATEGORY_META = {
    "personal": ("Personal", "#d5a349"), "study": ("Study", "#4e7d8a"),
    "work": ("Work", "#2f5640"), "habits": ("Habits", "#c66f4b"),
    "other": ("Other", "#7d7396"), "uncategorized": ("Uncategorized", "#9a8f7e"),
}


def category_distribution(entries):
    from collections import Counter
    counts = Counter(entry.category if entry.category in PRIMARY_CATEGORIES else "uncategorized" for entry in entries)
    keys = list(PRIMARY_CATEGORIES) + (["uncategorized"] if counts["uncategorized"] else [])
    total = len(entries)
    bases = {key: (100 * counts[key] // total if total else 0) for key in keys}
    if total:
        left = 100 - sum(bases.values())
        order = sorted(keys, key=lambda key: (-(100 * counts[key] % total), keys.index(key)))
        for key in order[:left]:
            bases[key] += 1
    categories = [dict(id=key, name=CATEGORY_META[key][0], percent=bases[key], count=counts[key], color=CATEGORY_META[key][1]) for key in keys]
    all_bases = {key: bases.get(key, 0) for key in (*PRIMARY_CATEGORIES, "uncategorized")}
    signature = "|".join(f"{key}:{all_bases[key]}" for key in all_bases)
    dominant = max(keys, key=lambda key: (counts[key], -keys.index(key))) if total else None
    title, description = ("The Blank Page", "Your writing rhythm will appear after your first page.") if not total else (f"The {CATEGORY_META[dominant][0]} Writer", "Lumi is shaping your writer portrait.")
    return categories, all_bases, signature, dominant, title, description


def _consecutive_days_ending_at(dates: set[date], end_date: date) -> int:
    streak = 0
    cursor = end_date
    while cursor in dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def compute_streak_event(
    session: Session,
    user_id: UUID,
    entry_date: date,
    *,
    had_entry_on_date_before: bool,
) -> StreakEvent:
    """Compute streak transition and Mon..Sun week activity for a journal date."""
    monday = entry_date - timedelta(days=entry_date.weekday())
    sunday = monday + timedelta(days=6)
    dates = set(
        session.scalars(
            select(distinct(JournalEntry.journal_date)).where(
                JournalEntry.user_id == user_id,
                JournalEntry.journal_date <= sunday,
            )
        )
    )

    current_streak = _consecutive_days_ending_at(dates, entry_date)
    if had_entry_on_date_before:
        previous_streak = current_streak
    else:
        previous_streak = _consecutive_days_ending_at(dates, entry_date - timedelta(days=1))

    return StreakEvent(
        previous_streak=previous_streak,
        current_streak=current_streak,
        extended_today=not had_entry_on_date_before,
        week_days=[(monday + timedelta(days=i)) in dates for i in range(7)],
        today_index=entry_date.weekday(),
    )


def _longest_streak(sorted_dates: list[date]) -> tuple[int, str]:
    if not sorted_dates:
        return 0, "—"

    best_len = 1
    best_start = sorted_dates[0]
    best_end = sorted_dates[0]

    run_start = sorted_dates[0]
    run_len = 1
    for prev_day, curr_day in zip(sorted_dates, sorted_dates[1:]):
        if curr_day == prev_day + timedelta(days=1):
            run_len += 1
        else:
            run_start = curr_day
            run_len = 1
        if run_len > best_len:
            best_len = run_len
            best_start = run_start
            best_end = curr_day

    if best_start == best_end:
        return best_len, _format_short_date(best_start)
    return best_len, f"{_format_short_date(best_start)} – {_format_short_date(best_end)}"


def _peak_time_labels(entries: list[JournalEntry], tz_offset_minutes: int) -> tuple[int | None, str, str]:
    """Return (peak_hour, peakHourLabel, peakWindowLabel).

    tz_offset_minutes is the number of minutes to ADD to UTC to obtain local time
    (for example, +420 for UTC+7).
    """
    if not entries:
        return None, "—", "—"

    offset = timedelta(minutes=tz_offset_minutes)
    local_times = [
        (entry.created_at.replace(tzinfo=timezone.utc) if entry.created_at.tzinfo is None else entry.created_at.astimezone(timezone.utc))
        + offset
        for entry in entries
    ]
    hour_counts = Counter(dt.hour for dt in local_times)
    peak_hour = max(hour_counts, key=lambda h: (hour_counts[h], -h))
    peak_minutes = [dt.minute for dt in local_times if dt.hour == peak_hour]
    avg_minute = round(sum(peak_minutes) / len(peak_minutes))
    if avg_minute == 60:
        avg_minute = 59

    hour_12 = peak_hour % 12 or 12
    ampm = "AM" if peak_hour < 12 else "PM"
    peak_hour_label = f"{hour_12}:{avg_minute:02d} {ampm}"

    if 5 <= peak_hour <= 11:
        window_label = "Early morning scribe"
    elif 12 <= peak_hour <= 16:
        window_label = "Afternoon reflector"
    elif 17 <= peak_hour <= 19:
        window_label = "Golden hour keeper"
    else:
        window_label = "Quiet night writer"

    return peak_hour, peak_hour_label, window_label


def _pick_illustrations(
    rows: list[tuple[JournalEntry, JournalImage | None]],
    image_storage,
) -> list[AnnualRecapIllustration]:
    verified = [
        (entry, image)
        for entry, image in rows
        if image is not None
        and has_owned_image_reference(image)
        and image_storage.exists(image.image_url)
    ]
    if not verified:
        return []

    if len(verified) <= 4:
        selected = verified
    else:
        selected = [verified[i * (len(verified) - 1) // 3] for i in range(4)]

    return [
        AnnualRecapIllustration(
            id=image.id,
            src=f"/api/entries/{entry.id}/pixel-art/content",
            caption=(entry.title or entry.content[:32].strip()),
            date=entry.journal_date.strftime("%b %d"),
        )
        for entry, image in selected
    ]


def _archetype(
    year: int,
    total_pages: int,
    active_days: int,
    total_words: int,
    longest_streak: int,
    peak_hour: int | None,
    peak_hour_label: str,
) -> tuple[str, str]:
    if total_pages == 0:
        return "The Blank Page", f"No entries recorded in {year} yet."
    if longest_streak >= 14:
        return "The Steady Flame", f"Held a {longest_streak}-day streak across {active_days} active days."
    if peak_hour is not None and (peak_hour >= 20 or peak_hour <= 4):
        return "The Night Owl", f"Most reflections arrived around {peak_hour_label} across {active_days} days."
    if peak_hour is not None and 5 <= peak_hour <= 11:
        return "The Dawn Scribe", f"Captured {total_pages} pages mostly in the morning hours."
    if peak_hour is not None and 17 <= peak_hour <= 19:
        return "The Dusk Keeper", f"Paused at golden hour across {active_days} active days."
    return "The Quiet Chronicler", f"Wrote {total_words} words across {total_pages} pages in {year}."


def build_annual_recap(
    session: Session,
    user_id: UUID,
    year: int,
    image_storage,
    tz_offset_minutes: int = 0,
) -> AnnualRecapResponse:
    """Build deterministic annual recap statistics and verified illustrations for a user."""
    rows = list(
        session.execute(
            select(JournalEntry, JournalImage)
            .outerjoin(JournalImage, JournalImage.entry_id == JournalEntry.id)
            .where(
                JournalEntry.user_id == user_id,
                JournalEntry.journal_date >= date(year, 1, 1),
                JournalEntry.journal_date <= date(year, 12, 31),
            )
            .order_by(
                JournalEntry.journal_date.asc(),
                JournalEntry.created_at.asc(),
                JournalEntry.id.asc(),
            )
        ).tuples()
    )

    entries = [entry for entry, _ in rows]
    total_pages = len(entries)
    sorted_dates = sorted({entry.journal_date for entry in entries})
    active_days = len(sorted_dates)
    total_words = sum(len(entry.content.split()) for entry in entries)
    longest_streak, longest_streak_range = _longest_streak(sorted_dates)

    monthly_counts = [0] * 12
    for entry in entries:
        monthly_counts[entry.journal_date.month - 1] += 1

    peak_hour, peak_hour_label, peak_window_label = _peak_time_labels(entries, tz_offset_minutes)
    illustrations = _pick_illustrations(rows, image_storage)
    archetype_title, archetype_line = _archetype(
        year, total_pages, active_days, total_words, longest_streak, peak_hour, peak_hour_label
    )
    categories, _, signature, dominant, persona_title, persona_description = category_distribution(entries)
    cache_signature = writer_persona_cache_signature(signature)
    cached_persona = session.scalar(select(AnnualRecapPersona).where(AnnualRecapPersona.user_id == user_id, AnnualRecapPersona.year == year))
    writer_persona = dict(title=persona_title, description=persona_description, dominantCategory=dominant, source="fallback", cached=False)
    if cached_persona and cached_persona.source == "groq" and cached_persona.distribution_signature == cache_signature:
        writer_persona.update(title=cached_persona.title, description=cached_persona.description, source="groq", cached=True)
    rhythm_counts = Counter()
    for entry in entries:
        created_at = entry.created_at.replace(tzinfo=timezone.utc) if entry.created_at.tzinfo is None else entry.created_at.astimezone(timezone.utc)
        local_hour = (created_at + timedelta(minutes=tz_offset_minutes)).hour
        if 5 <= local_hour < 12:
            rhythm_counts["Dawn"] += 1
        elif 12 <= local_hour < 17:
            rhythm_counts["Midday"] += 1
        elif 17 <= local_hour < 20:
            rhythm_counts["Dusk"] += 1
        else:
            rhythm_counts["Night"] += 1
    ranges = ("Dawn", "Midday", "Dusk", "Night")
    rhythm_counts = [(label, rhythm_counts[label]) for label in ranges]
    primary = max(rhythm_counts, key=lambda pair: (pair[1], -["Dawn", "Midday", "Dusk", "Night"].index(pair[0])))[0] if total_pages else None
    rhythm = [dict(label=label, percent=round(100 * count / total_pages) if total_pages else 0, isPrimary=label == primary) for label, count in rhythm_counts]

    return AnnualRecapResponse(
        year=year,
        totalPages=total_pages,
        activeDays=active_days,
        totalWords=total_words,
        longestStreak=longest_streak,
        longestStreakRange=longest_streak_range,
        monthlyCounts=monthly_counts,
        peakHourLabel=peak_hour_label,
        peakWindowLabel=peak_window_label,
        illustrations=illustrations,
        archetypeTitle=archetype_title,
        archetypeLine=archetype_line,
        categories=categories,
        dayRhythm=rhythm,
        writerPersona=writer_persona,
    )
