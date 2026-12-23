"""
AuraJournal — Context-Based Chapter & Google Maps Semantic Zoom Arc Builder
Segments a year of ~150-200 journal entries into 5 chronological context chapters,
each with 4-5 arcs and adaptive quiet / normal / packed side-story clustering.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal, Sequence

DensityTier = Literal["quiet", "normal", "packed"]


@dataclass
class JournalEntry:
    id: str
    created_at: datetime
    title: str
    text: str
    mood_valence: float          # -1.0 .. 1.0
    mood_label: str
    embedding: Sequence[float]   # e.g., 768-dim vector stored on entry save
    entities: set[str] = field(default_factory=set)
    has_photo: bool = False
    has_voice: bool = False
    bookmarked: bool = False

    @property
    def keepsake_score(self) -> float:
        word_bonus = min(len(self.text.split()) / 120.0, 1.5)
        return (
            (2.2 if self.has_photo else 0.0)
            + (1.5 if self.has_voice else 0.0)
            + (2.5 if self.bookmarked else 0.0)
            + word_bonus
        )


def cosine_distance(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1e-9
    nb = math.sqrt(sum(y * y for y in b)) or 1e-9
    return 1.0 - max(-1.0, min(1.0, dot / (na * nb)))


def mean_vector(entries: Sequence[JournalEntry]) -> list[float]:
    if not entries:
        return []
    dim = len(entries[0].embedding)
    totals = [0.0] * dim
    for e in entries:
        for i, v in enumerate(e.embedding):
            totals[i] += v
    n = float(len(entries))
    return [v / n for v in totals]


def boundary_shift_score(left: Sequence[JournalEntry], right: Sequence[JournalEntry]) -> float:
    """Weighted context shift combining semantics, mood, entity turnover, and cadence gap."""
    sem = cosine_distance(mean_vector(left), mean_vector(right))
    mood_l = sum(e.mood_valence for e in left) / len(left)
    mood_r = sum(e.mood_valence for e in right) / len(right)
    mood_delta = abs(mood_r - mood_l) / 2.0

    ent_l = set().union(*(e.entities for e in left))
    ent_r = set().union(*(e.entities for e in right))
    union = ent_l | ent_r
    entity_turnover = 1.0 - (len(ent_l & ent_r) / len(union)) if union else 0.0

    gap_days = max(0.0, (right[0].created_at - left[-1].created_at).days)
    time_gap = min(gap_days / 14.0, 1.0)

    return 0.45 * sem + 0.20 * mood_delta + 0.20 * entity_turnover + 0.15 * time_gap


def split_into_context_segments(
    entries: Sequence[JournalEntry],
    target_segments: int = 5,
    min_per_segment: int = 12,
    window: int = 6,
) -> list[list[JournalEntry]]:
    """Greedy peak-picking segmentation preserving chronological order."""
    ordered = sorted(entries, key=lambda e: e.created_at)
    n = len(ordered)
    if n < min_per_segment * 2 or target_segments <= 1:
        return [ordered]

    # Score every valid split point
    candidates: list[tuple[float, int]] = []
    for idx in range(min_per_segment, n - min_per_segment + 1):
        left = ordered[max(0, idx - window):idx]
        right = ordered[idx:min(n, idx + window)]
        candidates.append((boundary_shift_score(left, right), idx))

    candidates.sort(key=lambda pair: pair[0], reverse=True)
    chosen: list[int] = []
    for _, idx in candidates:
        if len(chosen) >= target_segments - 1:
            break
        if all(abs(idx - c) >= min_per_segment for c in chosen):
            chosen.append(idx)

    chosen.sort()
    cuts = [0, *chosen, n]
    return [ordered[cuts[i]:cuts[i + 1]] for i in range(len(cuts) - 1)]


def classify_and_cluster_arc(arc_entries: Sequence[JournalEntry]) -> dict:
    """
    Applies the Google Maps Semantic Zoom LOD rule:
    - Quiet (2-4): all visible directly at 2x
    - Normal (5-8): all visible cleanly along zoomed sub-path at 2x
    - Packed (9+): top 6 visible at 2x, remainder collapsed into '+N quiet notes' cluster bubble
    """
    n = len(arc_entries)
    if n <= 4:
        density: DensityTier = "quiet"
        primary_limit = n
    elif n <= 8:
        density = "normal"
        primary_limit = n
    else:
        density = "packed"
        primary_limit = 6

    ranked = sorted(arc_entries, key=lambda e: e.keepsake_score, reverse=True)
    primary_ids = {e.id for e in ranked[:primary_limit]}

    # Re-sort chronologically for trail order while preserving cluster flag
    ordered = sorted(arc_entries, key=lambda e: e.created_at)
    side_stories = [
        {
            "id": e.id,
            "date": e.created_at.strftime("%b %d"),
            "title": e.title,
            "mood": e.mood_label,
            "keepsake_score": round(e.keepsake_score, 2),
            "clustered": e.id not in primary_ids,
        }
        for e in ordered
    ]

    return {
        "density": density,
        "total_entries": n,
        "overview_glow_count": min(max(3, n // 2), 5),
        "clustered_count": max(0, n - primary_limit),
        "side_stories": side_stories,
    }
