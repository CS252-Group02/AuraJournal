"""Grid-based pixel-art backfill pipeline (manifest, slicing, staging, additive apply).

Generates no images itself and never calls external PixelLab APIs. Slices
pre-generated rows x cols sprite sheets into validated 128x128 RGBA PNG tiles,
stages them for review, and additively commits missing JournalImage rows and
disk PNGs without touching existing imaged entries.

Usage:
  ./.venv/bin/python scripts/backfill-grid-images.py --export-manifest /tmp/manifest.json --snapshot-existing /tmp/snapshot.json
  ./.venv/bin/python scripts/backfill-grid-images.py --slice --sheet /tmp/sheet0.png --manifest /tmp/manifest.json --offset 0 --count 9 --stage-dir /tmp/staged
  ./.venv/bin/python scripts/backfill-grid-images.py --apply --staged-dir /tmp/staged
  ./.venv/bin/python scripts/backfill-grid-images.py --verify-snapshot /tmp/snapshot.json
"""
from __future__ import annotations

import argparse
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path
import sys
from typing import Any
from uuid import UUID, uuid4

ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT / "src" / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dotenv import load_dotenv
from PIL import Image, ImageStat
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import database_url, journal_image_storage_dir
from app.database import make_engine
from app.models import JournalEntry, JournalImage, User
from app.services.image_lifecycle import generation_locks
from app.services.image_storage import ImageStorage, MAX_IMAGE_BYTES
from app.services.journal_images import attach_image
from app.services.pixellab import validate_png

DEFAULT_EMAIL = "roommates.demo2026@gmail.com"
TARGET_SIZE = (128, 128)
QUANTIZE_COLORS = 48
INSET_FALLBACK_RATIO = 0.06
LINE_STD_THRESHOLD = 24.0
COLOR_CLUSTER_DIST = 30.0
EDGE_CONTRAST_THRESHOLD = 24.0
BORDER_COLOR_DIST = 35.0
MAX_BORDER_CELL_RATIO = 0.35
MAX_DIVIDER_CELL_RATIO = 0.25
POSITION_TOLERANCE_RATIO = 0.18


class _Band:
    __slots__ = ("start", "end", "mean")

    def __init__(self, start: int, end: int, mean: tuple[float, float, float]) -> None:
        self.start = start
        self.end = end
        self.mean = mean

    @property
    def center(self) -> float:
        return (self.start + self.end) / 2.0

    @property
    def thickness(self) -> int:
        return self.end - self.start


def _color_dist(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)


def _to_rgb_composited(img: Image.Image) -> Image.Image:
    if img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info:
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (0, 0, 0, 255))
        return Image.alpha_composite(bg, rgba).convert("RGB")
    return img.convert("RGB")


def _open_grid_image(grid_bytes_or_image: bytes | bytearray | memoryview | Path | str | Image.Image) -> Image.Image:
    if isinstance(grid_bytes_or_image, Image.Image):
        return _to_rgb_composited(grid_bytes_or_image)
    if isinstance(grid_bytes_or_image, (bytes, bytearray, memoryview)):
        with Image.open(BytesIO(bytes(grid_bytes_or_image))) as img:
            return _to_rgb_composited(img)
    if isinstance(grid_bytes_or_image, (Path, str)):
        with Image.open(Path(grid_bytes_or_image)) as img:
            return _to_rgb_composited(img)
    raise TypeError(f"Unsupported grid input type: {type(grid_bytes_or_image).__name__}")


def _line_stats(
    rgb: Image.Image,
    axis: str,
    start_cross: int,
    end_cross: int,
    start_main: int,
    end_main: int,
) -> tuple[list[tuple[float, float, float]], list[float]]:
    means: list[tuple[float, float, float]] = []
    stds: list[float] = []
    if axis == "h":
        for y in range(start_main, end_main):
            st = ImageStat.Stat(rgb.crop((start_cross, y, end_cross, y + 1)))
            means.append((st.mean[0], st.mean[1], st.mean[2]))
            stds.append(max(st.stddev))
    else:
        for x in range(start_main, end_main):
            st = ImageStat.Stat(rgb.crop((x, start_cross, x + 1, end_cross)))
            means.append((st.mean[0], st.mean[1], st.mean[2]))
            stds.append(max(st.stddev))
    return means, stds


def _detect_outer_border(
    rgb: Image.Image,
    rows: int,
    cols: int,
) -> tuple[int, int, int, int, tuple[float, float, float] | None]:
    width, height = rgb.size
    row_means, row_stds = _line_stats(rgb, "h", 0, width, 0, height)
    col_means, col_stds = _line_stats(rgb, "v", 0, height, 0, width)

    edge_indices = [
        (row_means[0], row_stds[0]),
        (row_means[height - 1], row_stds[height - 1]),
        (col_means[0], col_stds[0]),
        (col_means[width - 1], col_stds[width - 1]),
    ]
    if not all(std <= LINE_STD_THRESHOLD for _, std in edge_indices):
        return 0, 0, width, height, None

    edge_colors = [mean for mean, _ in edge_indices]
    border_color = (
        sum(c[0] for c in edge_colors) / 4.0,
        sum(c[1] for c in edge_colors) / 4.0,
        sum(c[2] for c in edge_colors) / 4.0,
    )
    if any(_color_dist(c, border_color) > BORDER_COLOR_DIST for c in edge_colors):
        return 0, 0, width, height, None

    max_border_h = max(1, int((height / rows) * MAX_BORDER_CELL_RATIO))
    max_border_w = max(1, int((width / cols) * MAX_BORDER_CELL_RATIO))

    def scan_inward(
        means: list[tuple[float, float, float]],
        stds: list[float],
        limit: int,
        reverse: bool,
    ) -> int:
        n = len(means)
        count = 0
        while count < limit and count < n:
            idx = (n - 1 - count) if reverse else count
            if stds[idx] <= LINE_STD_THRESHOLD and _color_dist(means[idx], border_color) <= BORDER_COLOR_DIST:
                count += 1
            else:
                break
        if count >= limit:
            # Uniform region extends deep into cell content rather than being a frame border.
            return 0
        return count

    top = scan_inward(row_means, row_stds, max_border_h, False)
    bottom = scan_inward(row_means, row_stds, max_border_h, True)
    left = scan_inward(col_means, col_stds, max_border_w, False)
    right = scan_inward(col_means, col_stds, max_border_w, True)

    if top == 0 or bottom == 0 or left == 0 or right == 0:
        return 0, 0, width, height, None
    if left >= width - right or top >= height - bottom:
        return 0, 0, width, height, None
    return left, top, width - right, height - bottom, border_color


def _find_internal_bands(
    means: list[tuple[float, float, float]],
    stds: list[float],
    offset: int,
    expected_count: int,
    segments: int,
    border_color: tuple[float, float, float] | None = None,
) -> list[_Band]:
    if expected_count <= 0:
        return []
    span = len(means)
    max_div = max(4, int((span / segments) * MAX_DIVIDER_CELL_RATIO))

    raw_runs: list[tuple[int, int, tuple[float, float, float]]] = []
    run_start: int | None = None
    run_sum = [0.0, 0.0, 0.0]
    run_count = 0

    def close_run(end_idx: int) -> None:
        nonlocal run_start, run_sum, run_count
        if run_start is not None and run_count > 0:
            raw_runs.append(
                (
                    run_start,
                    end_idx,
                    (run_sum[0] / run_count, run_sum[1] / run_count, run_sum[2] / run_count),
                )
            )
        run_start = None
        run_sum = [0.0, 0.0, 0.0]
        run_count = 0

    for i in range(span):
        if stds[i] <= LINE_STD_THRESHOLD:
            if run_start is None:
                run_start = i
                run_sum = [means[i][0], means[i][1], means[i][2]]
                run_count = 1
            else:
                cur_mean = (run_sum[0] / run_count, run_sum[1] / run_count, run_sum[2] / run_count)
                if _color_dist(means[i], cur_mean) <= COLOR_CLUSTER_DIST:
                    run_sum[0] += means[i][0]
                    run_sum[1] += means[i][1]
                    run_sum[2] += means[i][2]
                    run_count += 1
                else:
                    close_run(i)
                    run_start = i
                    run_sum = [means[i][0], means[i][1], means[i][2]]
                    run_count = 1
        else:
            close_run(i)
    close_run(span)

    def has_sharp_edge(band_mean: tuple[float, float, float], probe_indices: range) -> bool:
        for idx in probe_indices:
            if 0 <= idx < span:
                if stds[idx] >= LINE_STD_THRESHOLD:
                    return True
                if _color_dist(band_mean, means[idx]) >= EDGE_CONTRAST_THRESHOLD:
                    step_prev = _color_dist(means[idx], means[idx - 1]) if idx > 0 else 0.0
                    step_next = _color_dist(means[idx], means[idx + 1]) if idx + 1 < span else 0.0
                    if max(step_prev, step_next) >= 15.0 or _color_dist(band_mean, means[idx]) >= 35.0:
                        return True
        return False

    candidates: list[tuple[int, int, tuple[float, float, float]]] = []
    for start, end, mean in raw_runs:
        thickness = end - start
        if start <= 0 or end >= span:
            continue
        if thickness > max_div:
            continue
        if not has_sharp_edge(mean, range(start - 4, start)):
            continue
        if not has_sharp_edge(mean, range(end, end + 4)):
            continue
        candidates.append((start, end, mean))

    cell_span = span / segments
    tol = max(12.0, cell_span * POSITION_TOLERANCE_RATIO)

    selected: list[_Band] = []
    for k in range(1, segments):
        expected_pos = offset + k * cell_span
        in_window = [
            cand
            for cand in candidates
            if abs((offset + (cand[0] + cand[1]) / 2.0) - expected_pos) <= tol
        ]
        if not in_window:
            raise ValueError(
                f"Missing internal divider band {k} near {expected_pos:.1f}px "
                f"(tolerance +/-{tol:.1f}px)."
            )

        def score_candidate(cand: tuple[int, int, tuple[float, float, float]]) -> float:
            s, e, m = cand
            t = e - s
            c = offset + (s + e) / 2.0
            pos_penalty = abs(c - expected_pos) / max(1.0, cell_span)
            border_penalty = (
                min(3.0, _color_dist(m, border_color) / 80.0)
                if border_color is not None
                else 0.0
            )
            fringe_penalty = 0.6 if t == 1 else 0.0
            std_penalty = (sum(stds[s:e]) / t) / 50.0
            return pos_penalty + border_penalty + fringe_penalty + std_penalty

        best_start, best_end, best_mean = min(in_window, key=score_candidate)

        # Strip 1-3px uniform anti-aliased transition halo flanking the core divider.
        adj_start = best_start
        for k_aa in (3, 2, 1):
            if best_start - k_aa <= 0:
                continue
            halo = range(best_start - k_aa, best_start)
            outside = best_start - k_aa - 1
            if all(stds[i] <= 35.0 for i in halo) and (
                stds[outside] > 35.0
                or _color_dist(means[best_start - k_aa], means[outside]) >= EDGE_CONTRAST_THRESHOLD
            ):
                adj_start = best_start - k_aa
                break
        if adj_start == best_start:
            for _ in range(2):
                prev_i = adj_start - 1
                if prev_i > 0 and stds[prev_i] <= 35.0 and _color_dist(means[prev_i], best_mean) <= 45.0:
                    adj_start = prev_i
                else:
                    break

        adj_end = best_end
        for k_aa in (3, 2, 1):
            if best_end + k_aa >= span:
                continue
            halo = range(best_end, best_end + k_aa)
            outside = best_end + k_aa
            if all(stds[i] <= 35.0 for i in halo) and (
                stds[outside] > 35.0
                or _color_dist(means[best_end + k_aa - 1], means[outside]) >= EDGE_CONTRAST_THRESHOLD
            ):
                adj_end = best_end + k_aa
                break
        if adj_end == best_end:
            for _ in range(2):
                next_i = adj_end
                if next_i < span - 1 and stds[next_i] <= 35.0 and _color_dist(means[next_i], best_mean) <= 45.0:
                    adj_end = next_i + 1
                else:
                    break

        band = _Band(offset + adj_start, offset + adj_end, best_mean)
        if selected and band.start < selected[-1].end:
            raise ValueError(f"Overlapping divider bands detected near {expected_pos:.1f}px.")
        selected.append(band)

    return selected


def normalize_tile_image(tile: Image.Image) -> bytes:
    """Center-crop to square, downsample to 128x128, quantize RGB->48 colors, return validated RGBA PNG."""
    cw, ch = tile.size
    if cw <= 0 or ch <= 0:
        raise ValueError(f"Invalid empty tile dimensions: {tile.size}")
    side = min(cw, ch)
    if cw != ch:
        left = (cw - side) // 2
        top = (ch - side) // 2
        tile = tile.crop((left, top, left + side, top + side))

    if side != TARGET_SIZE[0]:
        resample = (
            Image.Resampling.NEAREST
            if side >= TARGET_SIZE[0] and side % TARGET_SIZE[0] == 0
            else Image.Resampling.BOX
        )
        tile = tile.resize(TARGET_SIZE, resample=resample)

    # Pillow MEDIANCUT requires RGB rather than RGBA.
    quantized = tile.convert("RGB").quantize(
        colors=QUANTIZE_COLORS,
        method=Image.Quantize.MEDIANCUT,
        dither=Image.Dither.NONE,
    )
    rgba = quantized.convert("RGBA")
    buf = BytesIO()
    rgba.save(buf, format="PNG")
    clean = validate_png(buf.getvalue())
    if len(clean) > MAX_IMAGE_BYTES:
        raise ValueError(f"Validated tile exceeds 2 MiB limit ({len(clean)} bytes).")
    return clean


def slice_grid_image_with_metadata(
    grid_bytes_or_image: bytes | bytearray | memoryview | Path | str | Image.Image,
    rows: int = 3,
    cols: int = 3,
    allow_inset_fallback: bool = False,
) -> tuple[list[bytes], dict[str, Any]]:
    """Slice a rows x cols sprite sheet into validated 128x128 RGBA PNG tiles."""
    if rows < 1 or cols < 1:
        raise ValueError("rows and cols must be >= 1.")

    rgb = _open_grid_image(grid_bytes_or_image)
    width, height = rgb.size
    if width < cols or height < rows:
        raise ValueError(f"Grid image {width}x{height} is smaller than {cols}x{rows} cells.")

    x0, y0, x1, y1, border_color = _detect_outer_border(rgb, rows, cols)
    row_means, row_stds = _line_stats(rgb, "h", x0, x1, y0, y1)
    col_means, col_stds = _line_stats(rgb, "v", y0, y1, x0, x1)

    used_inset_fallback = False
    h_bands: list[_Band] = []
    v_bands: list[_Band] = []

    try:
        h_bands = _find_internal_bands(row_means, row_stds, y0, rows - 1, rows, border_color=border_color)
        v_bands = _find_internal_bands(col_means, col_stds, x0, cols - 1, cols, border_color=border_color)
    except ValueError as exc:
        if not allow_inset_fallback:
            raise ValueError(
                f"Grid divider validation failed for {rows}x{cols} sheet ({width}x{height}): {exc}"
            ) from exc
        used_inset_fallback = True

    row_ranges: list[tuple[int, int]] = []
    col_ranges: list[tuple[int, int]] = []
    if not used_inset_fallback:
        prev_y = y0
        for band in h_bands:
            row_ranges.append((prev_y, band.start))
            prev_y = band.end
        row_ranges.append((prev_y, y1))

        prev_x = x0
        for band in v_bands:
            col_ranges.append((prev_x, band.start))
            prev_x = band.end
        col_ranges.append((prev_x, x1))
    else:
        inner_w = x1 - x0
        inner_h = y1 - y0
        for r in range(rows):
            rs = y0 + round(r * inner_h / rows)
            re = y0 + round((r + 1) * inner_h / rows)
            inset_y = int(round((re - rs) * INSET_FALLBACK_RATIO))
            if re - rs - 2 * inset_y >= 1:
                rs += inset_y
                re -= inset_y
            row_ranges.append((rs, re))
        for c in range(cols):
            cs = x0 + round(c * inner_w / cols)
            ce = x0 + round((c + 1) * inner_w / cols)
            inset_x = int(round((ce - cs) * INSET_FALLBACK_RATIO))
            if ce - cs - 2 * inset_x >= 1:
                cs += inset_x
                ce -= inset_x
            col_ranges.append((cs, ce))

    tiles: list[bytes] = []
    cell_boxes: list[tuple[int, int, int, int]] = []
    for rs, re in row_ranges:
        for cs, ce in col_ranges:
            if ce <= cs or re <= rs:
                raise ValueError(f"Empty cell bounds ({cs}, {rs}, {ce}, {re}).")
            cell_boxes.append((cs, rs, ce, re))
            tiles.append(normalize_tile_image(rgb.crop((cs, rs, ce, re))))

    metadata: dict[str, Any] = {
        "image_size": [width, height],
        "rows": rows,
        "cols": cols,
        "interior_box": [x0, y0, x1, y1],
        "outer_border_detected": border_color is not None,
        "horizontal_dividers": [[b.start, b.end] for b in h_bands],
        "vertical_dividers": [[b.start, b.end] for b in v_bands],
        "used_inset_fallback": used_inset_fallback,
        "cell_boxes": [list(b) for b in cell_boxes],
    }
    return tiles, metadata


def slice_grid_image(
    grid_bytes_or_image: bytes | bytearray | memoryview | Path | str | Image.Image,
    rows: int = 3,
    cols: int = 3,
    allow_inset_fallback: bool = False,
) -> list[bytes]:
    """Slice a rows x cols grid image into row-major validated 128x128 RGBA PNG tiles."""
    tiles, _ = slice_grid_image_with_metadata(
        grid_bytes_or_image,
        rows=rows,
        cols=cols,
        allow_inset_fallback=allow_inset_fallback,
    )
    return tiles


def _load_manifest_entries(manifest_path: Path) -> list[dict[str, Any]]:
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))
    if isinstance(payload, dict) and isinstance(payload.get("entries"), list):
        return payload["entries"]
    if isinstance(payload, list):
        return payload
    raise ValueError(f"Invalid manifest JSON format in {manifest_path}")


def export_manifest(
    session: Session,
    email: str,
    output_path: Path | None = None,
) -> list[dict[str, Any]]:
    normalized_email = email.strip().lower()
    user = session.scalar(select(User).where(User.email == normalized_email))
    if user is None:
        raise SystemExit(f"User {normalized_email} was not found.")

    img_subq = select(JournalImage.entry_id).where(JournalImage.entry_id == JournalEntry.id)
    entries = list(
        session.scalars(
            select(JournalEntry)
            .where(JournalEntry.user_id == user.id, ~img_subq.exists())
            .order_by(JournalEntry.journal_date, JournalEntry.created_at, JournalEntry.id)
        )
    )

    manifest: list[dict[str, Any]] = []
    for idx, entry in enumerate(entries):
        excerpt = " ".join((entry.content or "").split())[:240]
        manifest.append(
            {
                "index": idx,
                "entry_id": str(entry.id),
                "journal_date": entry.journal_date.isoformat(),
                "category": entry.category,
                "title": entry.title,
                "ai_summary": entry.ai_summary,
                "content_excerpt": excerpt,
            }
        )

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    return manifest


def snapshot_existing_images(
    session: Session,
    storage: ImageStorage,
    email: str,
    output_path: Path | None = None,
) -> dict[str, Any]:
    normalized_email = email.strip().lower()
    user = session.scalar(select(User).where(User.email == normalized_email))
    if user is None:
        raise SystemExit(f"User {normalized_email} was not found.")

    rows = session.execute(
        select(JournalImage, JournalEntry)
        .join(JournalEntry, JournalEntry.id == JournalImage.entry_id)
        .where(JournalEntry.user_id == user.id)
        .order_by(JournalEntry.journal_date, JournalEntry.created_at, JournalEntry.id)
    ).all()

    items: list[dict[str, Any]] = []
    for img, _entry in rows:
        data = storage.read(img.image_url)
        exists = data is not None and storage.exists(img.image_url)
        items.append(
            {
                "entry_id": str(img.entry_id),
                "image_id": str(img.id),
                "image_url": img.image_url,
                "exists": exists,
                "sha256": hashlib.sha256(data).hexdigest() if data is not None else None,
                "size_bytes": len(data) if data is not None else None,
            }
        )

    snapshot = {
        "email": normalized_email,
        "count": len(items),
        "images": items,
    }
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(snapshot, indent=2) + "\n", encoding="utf-8")

    return snapshot


def verify_snapshot(
    session: Session,
    storage: ImageStorage,
    snapshot_path: Path,
    email: str,
) -> dict[str, Any]:
    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))
    expected_items = payload["images"] if isinstance(payload, dict) else payload

    normalized_email = email.strip().lower()
    user = session.scalar(select(User).where(User.email == normalized_email))
    if user is None:
        raise SystemExit(f"User {normalized_email} was not found.")

    current_rows = list(
        session.scalars(
            select(JournalImage)
            .join(JournalEntry, JournalEntry.id == JournalImage.entry_id)
            .where(JournalEntry.user_id == user.id)
        )
    )
    by_entry = {str(img.entry_id): img for img in current_rows}

    mismatches: list[str] = []
    for item in expected_items:
        eid = item["entry_id"]
        cur = by_entry.get(eid)
        if cur is None:
            mismatches.append(f"{eid}: missing JournalImage row")
            continue
        if str(cur.id) != item["image_id"]:
            mismatches.append(f"{eid}: image_id changed ({item['image_id']} -> {cur.id})")
            continue
        if cur.image_url != item["image_url"]:
            mismatches.append(f"{eid}: image_url changed ({item['image_url']} -> {cur.image_url})")
            continue
        data = storage.read(cur.image_url)
        if data is None:
            mismatches.append(f"{eid}: missing file on disk ({cur.image_url})")
            continue
        digest = hashlib.sha256(data).hexdigest()
        if item.get("sha256") and digest != item["sha256"]:
            mismatches.append(f"{eid}: sha256 mismatch")

    disk_referenced = sum(1 for img in current_rows if storage.exists(img.image_url))
    pixel_dir = storage.root / "pixel-art"
    disk_total_pngs = sum(1 for _ in pixel_dir.glob("*/*.png")) if pixel_dir.exists() else 0

    if mismatches:
        raise SystemExit("Snapshot verification failed:\n  " + "\n  ".join(mismatches[:20]))

    return {
        "verified_preserved": len(expected_items),
        "current_journal_images": len(current_rows),
        "current_referenced_disk_pngs": disk_referenced,
        "disk_total_pngs": disk_total_pngs,
    }


def _write_preview_contact_sheet(tiles: list[bytes], dest_path: Path, cols: int) -> None:
    if not tiles:
        return
    rows = math.ceil(len(tiles) / cols)
    pad = 8
    tile_w, tile_h = TARGET_SIZE
    canvas = Image.new(
        "RGBA",
        (cols * tile_w + (cols + 1) * pad, rows * tile_h + (rows + 1) * pad),
        (24, 24, 28, 255),
    )
    for idx, tile_bytes in enumerate(tiles):
        r = idx // cols
        c = idx % cols
        with Image.open(BytesIO(tile_bytes)) as tile_img:
            canvas.paste(tile_img, (pad + c * (tile_w + pad), pad + r * (tile_h + pad)))
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(dest_path, format="PNG")


def stage_sliced_sheet(
    sheet_path: Path,
    entry_ids: list[str],
    stage_dir: Path,
    *,
    rows: int = 3,
    cols: int = 3,
    allow_inset_fallback: bool = False,
) -> list[dict[str, Any]]:
    if not entry_ids:
        raise ValueError("At least one entry_id is required when staging a sheet.")
    if len(entry_ids) > rows * cols:
        raise ValueError(f"Got {len(entry_ids)} entry_ids for a {rows}x{cols} grid ({rows * cols} tiles).")

    parsed_ids = [UUID(eid.strip()) for eid in entry_ids]
    tiles, meta = slice_grid_image_with_metadata(
        sheet_path,
        rows=rows,
        cols=cols,
        allow_inset_fallback=allow_inset_fallback,
    )

    stage_dir.mkdir(parents=True, exist_ok=True)
    selected_tiles = tiles[: len(parsed_ids)]
    staged_records: list[dict[str, Any]] = []

    for tile_idx, (eid, tile_bytes) in enumerate(zip(parsed_ids, selected_tiles)):
        tile_path = stage_dir / f"{eid}.png"
        tile_path.write_bytes(tile_bytes)
        staged_records.append(
            {
                "entry_id": str(eid),
                "file": tile_path.name,
                "sha256": hashlib.sha256(tile_bytes).hexdigest(),
                "size_bytes": len(tile_bytes),
                "source_sheet": str(sheet_path),
                "tile_index": tile_idx,
                "used_inset_fallback": meta["used_inset_fallback"],
            }
        )

    preview_path = stage_dir / "previews" / f"{sheet_path.stem}_preview.png"
    _write_preview_contact_sheet(selected_tiles, preview_path, cols=cols)

    index_path = stage_dir / "staged_index.json"
    existing_by_id: dict[str, dict[str, Any]] = {}
    if index_path.exists():
        loaded = json.loads(index_path.read_text(encoding="utf-8"))
        for rec in loaded.get("tiles", []):
            existing_by_id[rec["entry_id"]] = rec
    for rec in staged_records:
        existing_by_id[rec["entry_id"]] = rec
    index_path.write_text(
        json.dumps({"count": len(existing_by_id), "tiles": list(existing_by_id.values())}, indent=2) + "\n",
        encoding="utf-8",
    )
    return staged_records


def _parse_entry_ids_arg(raw_values: list[str] | None) -> list[str]:
    if not raw_values:
        return []
    result: list[str] = []
    for item in raw_values:
        for part in item.split(","):
            cleaned = part.strip()
            if cleaned:
                result.append(cleaned)
    return result


def _load_staged_tiles(stage_dir: Path, manifest_path: Path | None = None) -> list[tuple[UUID, bytes]]:
    if not stage_dir.is_dir():
        raise SystemExit(f"Staged directory not found: {stage_dir}")

    if manifest_path is not None:
        manifest_entries = _load_manifest_entries(manifest_path)
        ordered_ids = [UUID(str(item["entry_id"])) for item in manifest_entries]
        staged_files = []
        missing = []
        for eid in ordered_ids:
            path = stage_dir / f"{eid}.png"
            if not path.is_file():
                missing.append(str(eid))
            else:
                staged_files.append((eid, path))
        if missing:
            raise SystemExit(f"Missing staged PNGs for {len(missing)} manifest entries (first: {missing[0]}).")
    else:
        staged_files = []
        for path in sorted(stage_dir.glob("*.png")):
            try:
                eid = UUID(path.stem)
            except ValueError:
                continue
            staged_files.append((eid, path))

    if not staged_files:
        raise SystemExit(f"No valid <entry_uuid>.png tiles found in {stage_dir}.")

    validated: list[tuple[UUID, bytes]] = []
    for eid, path in staged_files:
        raw = path.read_bytes()
        clean = validate_png(raw)
        if len(clean) > MAX_IMAGE_BYTES:
            raise ValueError(f"Staged tile {path.name} exceeds 2 MiB limit ({len(clean)} bytes).")
        validated.append((eid, clean))
    return validated


def apply_staged_images(
    engine,
    storage: ImageStorage,
    email: str,
    staged_tiles: list[tuple[UUID, bytes]],
    *,
    dry_run: bool = False,
) -> dict[str, int]:
    normalized_email = email.strip().lower()
    with Session(engine) as session:
        user_id = session.scalar(select(User.id).where(User.email == normalized_email))
        if user_id is None:
            raise SystemExit(f"User {normalized_email} was not found.")

    applied = 0
    skipped_existing = 0
    skipped_missing = 0

    for entry_id, clean_png in staged_tiles:
        clean_png = validate_png(clean_png)
        if len(clean_png) > MAX_IMAGE_BYTES:
            raise ValueError(f"Tile for {entry_id} exceeds 2 MiB limit.")

        with generation_locks(engine, entry_id):
            with Session(engine) as session:
                entry = session.scalar(
                    select(JournalEntry).where(
                        JournalEntry.id == entry_id,
                        JournalEntry.user_id == user_id,
                    )
                )
                if entry is None:
                    skipped_missing += 1
                    continue
                if entry.image is not None:
                    skipped_existing += 1
                    continue
                if dry_run:
                    applied += 1
                    continue

                image_id = uuid4()
                key = storage.save(entry_id, image_id, clean_png)
                try:
                    attach_image(session, user_id, entry_id, image_id, key)
                    session.commit()
                except Exception:
                    session.rollback()
                    storage.delete(key)
                    raise
                applied += 1

    return {
        "applied": applied,
        "skipped_existing": skipped_existing,
        "skipped_missing": skipped_missing,
    }


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Grid pixel-art slicing, staging, and additive backfill tool.")
    parser.add_argument("--email", default=DEFAULT_EMAIL, help="Target user email.")

    parser.add_argument("--export-manifest", type=Path, help="Export un-imaged entries JSON manifest.")
    parser.add_argument("--snapshot-existing", type=Path, help="Write read-only snapshot of existing JournalImages.")
    parser.add_argument("--verify-snapshot", type=Path, help="Verify existing snapshot integrity and counts.")

    parser.add_argument("--slice", action="store_true", help="Slice sprite sheet(s) into --stage-dir.")
    parser.add_argument("--sheet", type=Path, help="Path to a grid PNG sheet for --slice.")
    parser.add_argument("--sheets-manifest", type=Path, help="JSON list/object describing multiple sheets to slice.")
    parser.add_argument("--entry-ids", nargs="+", help="Entry UUIDs in row-major order for --sheet.")
    parser.add_argument("--manifest", type=Path, help="Entry manifest JSON path.")
    parser.add_argument("--offset", type=int, default=0, help="Start offset into --manifest for --slice.")
    parser.add_argument("--count", type=int, default=None, help="Number of entries from --manifest for --slice.")
    parser.add_argument("--rows", type=int, default=3, help="Grid rows (default 3).")
    parser.add_argument("--cols", type=int, default=3, help="Grid cols (default 3).")
    parser.add_argument(
        "--allow-inset-fallback",
        action="store_true",
        help="Fallback to 6%% inner cell inset if exact dividers are not detected.",
    )
    parser.add_argument("--stage-dir", "--staged-dir", dest="stage_dir", type=Path, help="Staging directory for tiles.")

    parser.add_argument("--apply", action="store_true", help="Additively write staged PNGs to disk and local DB.")
    parser.add_argument("--dry-run", action="store_true", help="Validate --apply without touching disk or DB.")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    did_work = False

    if args.slice:
        did_work = True
        if args.stage_dir is None:
            raise SystemExit("--slice requires --stage-dir.")
        manifest_entries = _load_manifest_entries(args.manifest) if args.manifest else None

        if args.sheets_manifest is not None:
            raw_sheets = json.loads(args.sheets_manifest.read_text(encoding="utf-8"))
            items = raw_sheets["sheets"] if isinstance(raw_sheets, dict) else raw_sheets
            total_staged = 0
            for item in items:
                s_path = Path(item["sheet"])
                s_rows = int(item.get("rows", args.rows))
                s_cols = int(item.get("cols", args.cols))
                if "entry_ids" in item:
                    eids = [str(x) for x in item["entry_ids"]]
                elif manifest_entries is not None:
                    s_off = int(item.get("offset", 0))
                    s_cnt = int(item.get("count", s_rows * s_cols))
                    eids = [str(e["entry_id"]) for e in manifest_entries[s_off : s_off + s_cnt]]
                else:
                    raise SystemExit("Each sheet in --sheets-manifest needs entry_ids or --manifest.")
                recs = stage_sliced_sheet(
                    s_path,
                    eids,
                    args.stage_dir,
                    rows=s_rows,
                    cols=s_cols,
                    allow_inset_fallback=args.allow_inset_fallback,
                )
                total_staged += len(recs)
            print(f"Staged {total_staged} validated tile(s) from {len(items)} sheet(s) into {args.stage_dir}.")
        else:
            if args.sheet is None:
                raise SystemExit("--slice requires --sheet or --sheets-manifest.")
            eids = _parse_entry_ids_arg(args.entry_ids)
            if not eids:
                if manifest_entries is None:
                    raise SystemExit("--slice requires --entry-ids or --manifest.")
                count = args.count if args.count is not None else (args.rows * args.cols)
                eids = [str(e["entry_id"]) for e in manifest_entries[args.offset : args.offset + count]]
            recs = stage_sliced_sheet(
                args.sheet,
                eids,
                args.stage_dir,
                rows=args.rows,
                cols=args.cols,
                allow_inset_fallback=args.allow_inset_fallback,
            )
            print(f"Staged {len(recs)} validated tile(s) into {args.stage_dir}.")

    needs_db = bool(args.export_manifest or args.snapshot_existing or args.verify_snapshot or args.apply)
    if needs_db:
        load_dotenv(ROOT / ".env")
        engine = make_engine(database_url())
        storage = ImageStorage(journal_image_storage_dir())
        try:
            if args.snapshot_existing is not None:
                did_work = True
                with Session(engine) as session:
                    snap = snapshot_existing_images(
                        session,
                        storage,
                        args.email,
                        args.snapshot_existing,
                    )
                print(f"Snapshotted {snap['count']} existing JournalImage row(s) to {args.snapshot_existing}.")

            if args.export_manifest is not None:
                did_work = True
                with Session(engine) as session:
                    manifest = export_manifest(session, args.email, args.export_manifest)
                date_range = (
                    f"{manifest[0]['journal_date']}..{manifest[-1]['journal_date']}"
                    if manifest
                    else "none"
                )
                print(
                    f"Exported {len(manifest)} un-imaged entry row(s) ({date_range}) to {args.export_manifest}."
                )

            if args.apply:
                did_work = True
                if args.stage_dir is None:
                    raise SystemExit("--apply requires --staged-dir.")
                staged_tiles = _load_staged_tiles(args.stage_dir, args.manifest)
                stats = apply_staged_images(
                    engine,
                    storage,
                    args.email,
                    staged_tiles,
                    dry_run=args.dry_run,
                )
                mode = "DRY-RUN" if args.dry_run else "APPLIED"
                print(
                    f"{mode}: applied={stats['applied']} "
                    f"skipped_existing={stats['skipped_existing']} "
                    f"skipped_missing={stats['skipped_missing']}"
                )

            if args.verify_snapshot is not None:
                did_work = True
                with Session(engine) as session:
                    report = verify_snapshot(session, storage, args.verify_snapshot, args.email)
                print(
                    f"Verified snapshot: preserved={report['verified_preserved']} "
                    f"current_journal_images={report['current_journal_images']} "
                    f"current_referenced_disk_pngs={report['current_referenced_disk_pngs']} "
                    f"disk_total_pngs={report['disk_total_pngs']}"
                )
        finally:
            engine.dispose()

    if not did_work:
        parser.print_help()
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
