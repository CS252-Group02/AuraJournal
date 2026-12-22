"""Unit and acceptance tests for scripts/backfill-grid-images.py (no live Postgres needed)."""
from __future__ import annotations

import ast
from contextlib import contextmanager
from io import BytesIO
import importlib.util
import json
from pathlib import Path
import sys
from types import SimpleNamespace
from uuid import UUID, uuid4

from PIL import Image, ImageDraw
import pytest

from app.models import JournalEntry, JournalImage, User
from app.services.image_storage import ImageStorage, MAX_IMAGE_BYTES
from app.services.pixellab import validate_png

ROOT = Path(__file__).resolve().parents[3]
SCRIPT_PATH = ROOT / "scripts" / "backfill-grid-images.py"


def _load_backfill_module():
    spec = importlib.util.spec_from_file_location("backfill_grid_images", SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _cell_palette(rows: int, cols: int) -> list[tuple[int, int, int]]:
    # Distinct vivid colors guaranteed far from black (0,0,0) and magenta (255,0,255).
    base = [
        (220, 70, 50),
        (50, 175, 90),
        (60, 130, 225),
        (235, 185, 55),
        (165, 95, 210),
        (45, 185, 195),
        (235, 120, 45),
        (125, 195, 65),
        (215, 100, 145),
        (95, 105, 215),
        (190, 150, 90),
        (75, 150, 130),
        (205, 85, 95),
        (140, 165, 220),
        (175, 200, 95),
        (230, 155, 125),
    ]
    return base[: rows * cols]


def _make_synthetic_grid_png(
    *,
    rows: int = 3,
    cols: int = 3,
    cell_w: int = 256,
    cell_h: int = 256,
    divider_px: int = 10,
    outer_border_px: int = 12,
    divider_rgb: tuple[int, int, int] = (0, 0, 0),
    mode: str = "RGB",
) -> tuple[bytes, list[tuple[int, int, int]]]:
    colors = _cell_palette(rows, cols)
    total_w = outer_border_px * 2 + cols * cell_w + (cols - 1) * divider_px
    total_h = outer_border_px * 2 + rows * cell_h + (rows - 1) * divider_px

    fill = (*divider_rgb, 255) if mode == "RGBA" else divider_rgb
    img = Image.new(mode, (total_w, total_h), fill)
    draw = ImageDraw.Draw(img)

    for r in range(rows):
        for c in range(cols):
            idx = r * cols + c
            rgb = colors[idx]
            accent = (max(20, rgb[0] - 40), min(240, rgb[1] + 35), max(20, rgb[2] - 30))
            cell_fill = (*rgb, 255) if mode == "RGBA" else rgb
            accent_fill = (*accent, 255) if mode == "RGBA" else accent

            x0 = outer_border_px + c * (cell_w + divider_px)
            y0 = outer_border_px + r * (cell_h + divider_px)
            x1 = x0 + cell_w - 1
            y1 = y0 + cell_h - 1
            draw.rectangle([x0, y0, x1, y1], fill=cell_fill)
            # Textured center motif so row/col line stddev is clearly non-zero.
            pad_x = cell_w // 4
            pad_y = cell_h // 4
            draw.rectangle([x0 + pad_x, y0 + pad_y, x1 - pad_x, y1 - pad_y], fill=accent_fill)

    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue(), colors


def _near_color(pixel: tuple[int, ...], target: tuple[int, int, int], tol: int = 12) -> bool:
    return all(abs(pixel[i] - target[i]) <= tol for i in range(3))


@pytest.mark.parametrize(
    ("rows", "cols", "divider_rgb", "mode", "outer_border_px"),
    [
        (3, 3, (0, 0, 0), "RGB", 12),
        (3, 3, (255, 0, 255), "RGBA", 12),
        (4, 4, (0, 0, 0), "RGBA", 10),
        (4, 4, (255, 0, 255), "RGB", 0),
    ],
)
def test_slice_grid_produces_clean_validated_128_rgba_tiles_without_divider_bleed(
    rows, cols, divider_rgb, mode, outer_border_px
):
    mod = _load_backfill_module()
    grid_bytes, expected_colors = _make_synthetic_grid_png(
        rows=rows,
        cols=cols,
        cell_w=256,
        cell_h=256,
        divider_px=10,
        outer_border_px=outer_border_px,
        divider_rgb=divider_rgb,
        mode=mode,
    )

    tiles = mod.slice_grid_image(grid_bytes, rows=rows, cols=cols)
    assert len(tiles) == rows * cols

    for idx, tile_bytes in enumerate(tiles):
        assert len(tile_bytes) <= MAX_IMAGE_BYTES
        validated = validate_png(tile_bytes)
        with Image.open(BytesIO(validated)) as tile_img:
            assert tile_img.format == "PNG"
            assert tile_img.size == (128, 128)
            assert tile_img.mode == "RGBA"
            assert getattr(tile_img, "n_frames", 1) == 1

            raw = tile_img.tobytes()
            pixels = [
                (raw[i], raw[i + 1], raw[i + 2], raw[i + 3])
                for i in range(0, len(raw), 4)
            ]
            # Zero divider pixels (#000000 or #FF00FF) may bleed into any tile.
            assert not any(_near_color(px, divider_rgb, tol=15) for px in pixels), (
                f"Divider color {divider_rgb} bled into tile {idx}"
            )
            # Corner pixel (outside center motif) matches the expected row-major cell color.
            corner = tile_img.getpixel((4, 4))
            assert _near_color(corner, expected_colors[idx], tol=15), (
                f"Tile {idx} corner {corner} did not match expected cell color {expected_colors[idx]}"
            )


def test_missing_or_malformed_dividers_raise_unless_allow_inset_fallback(tmp_path):
    mod = _load_backfill_module()

    # 1. No divider bands at all (textured gradient-like image with no solid divider rows/cols).
    no_div = Image.new("RGB", (768, 768))
    px = no_div.load()
    for y in range(768):
        for x in range(768):
            px[x, y] = ((x * 3) % 200 + 30, (y * 5) % 200 + 30, ((x + y) * 2) % 200 + 30)
    buf = BytesIO()
    no_div.save(buf, format="PNG")
    no_div_bytes = buf.getvalue()

    with pytest.raises(ValueError):
        mod.slice_grid_image(no_div_bytes, rows=3, cols=3)

    fallback_tiles = mod.slice_grid_image(
        no_div_bytes, rows=3, cols=3, allow_inset_fallback=True
    )
    assert len(fallback_tiles) == 9
    for tile in fallback_tiles:
        validate_png(tile)

    # 2. Malformed divider count: a 2x2 grid passed as 3x3 must fail unless allow_inset_fallback=True.
    two_by_two, _ = _make_synthetic_grid_png(rows=2, cols=2, cell_w=256, cell_h=256)
    with pytest.raises(ValueError):
        mod.slice_grid_image(two_by_two, rows=3, cols=3)

    # 3. CLI --slice --stage-dir rejects missing dividers without --allow-inset-fallback,
    #    and writes <entry_id>.png + staged_index.json with --allow-inset-fallback.
    sheet_path = tmp_path / "no_div.png"
    sheet_path.write_bytes(no_div_bytes)
    entry_ids = [str(uuid4()) for _ in range(9)]
    stage_dir = tmp_path / "staged"

    with pytest.raises(ValueError):
        mod.main([
            "--slice",
            "--sheet", str(sheet_path),
            "--rows", "3",
            "--cols", "3",
            "--entry-ids", *entry_ids,
            "--stage-dir", str(stage_dir),
        ])

    rc = mod.main([
        "--slice",
        "--sheet", str(sheet_path),
        "--rows", "3",
        "--cols", "3",
        "--entry-ids", *entry_ids,
        "--stage-dir", str(stage_dir),
        "--allow-inset-fallback",
    ])
    assert rc == 0
    for eid in entry_ids:
        tile_path = stage_dir / f"{eid}.png"
        assert tile_path.is_file()
        validate_png(tile_path.read_bytes())
    index_data = json.loads((stage_dir / "staged_index.json").read_text(encoding="utf-8"))
    assert index_data["count"] == 9


def test_apply_staged_images_is_strictly_additive_and_skips_existing(tmp_path, monkeypatch):
    mod = _load_backfill_module()

    user_id = uuid4()
    email = "roommates.demo2026@gmail.com"
    existing_entry_id = uuid4()
    existing_image_id = uuid4()
    unimaged_entry_id = uuid4()
    missing_entry_id = uuid4()

    storage = ImageStorage(tmp_path / "storage")

    # Pre-seed an existing JournalImage + PNG on disk that MUST remain untouched.
    preexisting_buf = BytesIO()
    Image.new("RGBA", (128, 128), (120, 180, 140, 255)).save(preexisting_buf, format="PNG")
    preexisting_png = validate_png(preexisting_buf.getvalue())
    existing_key = storage.save(existing_entry_id, existing_image_id, preexisting_png)
    existing_image = SimpleNamespace(
        id=existing_image_id,
        entry_id=existing_entry_id,
        image_url=existing_key,
        file_format="png",
    )

    existing_entry = SimpleNamespace(
        id=existing_entry_id,
        user_id=user_id,
        image=existing_image,
    )
    unimaged_entry = SimpleNamespace(
        id=unimaged_entry_id,
        user_id=user_id,
        image=None,
    )

    entries_by_id = {
        existing_entry_id: existing_entry,
        unimaged_entry_id: unimaged_entry,
    }

    class FakeSession:
        def __init__(self, _engine=None):
            self.added = []
            self.committed = False
            self.rolled_back = False

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def scalar(self, stmt):
            sql = str(stmt)
            if "FROM users" in sql:
                return user_id
            # Inspect compiled bound params to route JournalEntry lookup cleanly.
            params = stmt.compile().params
            for val in params.values():
                if val in entries_by_id:
                    return entries_by_id[val]
            return None

        def add(self, obj):
            self.added.append(obj)

        def flush(self):
            pass

        def commit(self):
            self.committed = True

        def rollback(self):
            self.rolled_back = True

    @contextmanager
    def fake_generation_locks(_engine, _entry_id):
        yield

    attach_calls = []
    real_attach_image = mod.attach_image

    def spy_attach_image(session, uid, eid, image_id, key):
        attach_calls.append((uid, eid, image_id, key))
        return real_attach_image(session, uid, eid, image_id, key)

    monkeypatch.setattr(mod, "Session", FakeSession)
    monkeypatch.setattr(mod, "generation_locks", fake_generation_locks)
    monkeypatch.setattr(mod, "attach_image", spy_attach_image)

    grid_bytes, _ = _make_synthetic_grid_png(rows=3, cols=3)
    tiles = mod.slice_grid_image(grid_bytes, rows=3, cols=3)

    stats = mod.apply_staged_images(
        object(),
        storage,
        email,
        [
            (existing_entry_id, tiles[0]),
            (unimaged_entry_id, tiles[1]),
            (missing_entry_id, tiles[2]),
        ],
    )

    assert stats == {"applied": 1, "skipped_existing": 1, "skipped_missing": 1}

    # Existing imaged entry must never be overwritten or have extra files written.
    assert existing_entry.image is existing_image
    assert storage.read(existing_key) == preexisting_png
    existing_dir = storage.root / "pixel-art" / str(existing_entry_id)
    assert [p.name for p in existing_dir.iterdir()] == [f"{existing_image_id}.png"]

    # Un-imaged entry must receive the validated tile via ImageStorage.save + attach_image.
    assert len(attach_calls) == 1
    called_uid, called_eid, called_img_id, called_key = attach_calls[0]
    assert called_uid == user_id
    assert called_eid == unimaged_entry_id
    assert called_key == f"pixel-art/{unimaged_entry_id}/{called_img_id}.png"
    assert isinstance(unimaged_entry.image, JournalImage)
    assert unimaged_entry.image.image_url == called_key
    assert storage.read(called_key) == tiles[1]


def test_apply_cleans_up_newly_written_file_if_db_commit_fails(tmp_path, monkeypatch):
    mod = _load_backfill_module()
    user_id = uuid4()
    entry_id = uuid4()
    storage = ImageStorage(tmp_path / "storage")
    entry = SimpleNamespace(id=entry_id, user_id=user_id, image=None)

    class FailingCommitSession:
        def __init__(self, _engine=None):
            self.rolled_back = False

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def scalar(self, stmt):
            if "FROM users" in str(stmt):
                return user_id
            params = stmt.compile().params
            return entry if entry_id in params.values() else None

        def add(self, _obj):
            pass

        def flush(self):
            pass

        def commit(self):
            raise RuntimeError("Simulated DB commit failure")

        def rollback(self):
            self.rolled_back = True

    @contextmanager
    def fake_generation_locks(_engine, _entry_id):
        yield

    monkeypatch.setattr(mod, "Session", FailingCommitSession)
    monkeypatch.setattr(mod, "generation_locks", fake_generation_locks)

    grid_bytes, _ = _make_synthetic_grid_png(rows=3, cols=3)
    tile = mod.slice_grid_image(grid_bytes, rows=3, cols=3)[0]

    with pytest.raises(RuntimeError, match="Simulated DB commit failure"):
        mod.apply_staged_images(object(), storage, "roommates.demo2026@gmail.com", [(entry_id, tile)])

    entry_dir = storage.root / "pixel-art" / str(entry_id)
    leftovers = list(entry_dir.glob("*.png")) if entry_dir.exists() else []
    assert leftovers == [], f"Orphan PNG left behind after commit failure: {leftovers}"


def test_backfill_script_avoids_create_app_and_pixellab_api():
    source = SCRIPT_PATH.read_text(encoding="utf-8")
    tree = ast.parse(source)
    names = {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)}
    attrs = {node.attr for node in ast.walk(tree) if isinstance(node, ast.Attribute)}
    assert "create_app" not in names and "create_app" not in attrs
    assert "PixelLabClient" not in names
    assert "pixellab.ai" not in source


def test_slice_grid_handles_antialiased_soft_gray_dividers_without_bleed():
    mod = _load_backfill_module()
    total = 1024
    div = 10
    starts = [(0, 335), (345, 680), (690, 1024)]
    colors = _cell_palette(3, 3)

    img = Image.new("RGB", (total, total), (0, 0, 0))
    draw = ImageDraw.Draw(img)
    for r in range(3):
        for c in range(3):
            rgb = colors[r * 3 + c]
            x0, x1 = starts[c]
            y0, y1 = starts[r]
            draw.rectangle([x0, y0, x1 - 1, y1 - 1], fill=rgb)
            accent = (max(35, rgb[0] - 40), min(245, rgb[1] + 35), max(35, rgb[2] - 30))
            draw.rectangle([x0 + 40, y0 + 40, x1 - 41, y1 - 41], fill=accent)

    # 1px mid-gray anti-aliased edge adjacent to each #000000 divider.
    for div_s, div_e in [(335, 345), (680, 690)]:
        for x in range(total):
            img.putpixel((x, div_s - 1), (95, 90, 82))
            img.putpixel((x, div_e), (95, 90, 82))
        for y in range(total):
            img.putpixel((div_s - 1, y), (95, 90, 82))
            img.putpixel((div_e, y), (95, 90, 82))

    buf = BytesIO()
    img.save(buf, format="PNG")
    tiles = mod.slice_grid_image(buf.getvalue(), rows=3, cols=3)
    assert len(tiles) == 9
    for idx, tile_bytes in enumerate(tiles):
        with Image.open(BytesIO(validate_png(tile_bytes))) as tile_img:
            assert not _near_color(tile_img.getpixel((0, 64)), (0, 0, 0), tol=25)
            assert not _near_color(tile_img.getpixel((0, 64)), (95, 90, 82), tol=20)
            assert _near_color(tile_img.getpixel((4, 4)), colors[idx], tol=15)


def test_slice_grid_handles_rgba_transparent_outer_margin_with_dirty_rgb():
    mod = _load_backfill_module()
    total = 1024
    margin = 16
    div = 10
    cell = (total - 2 * margin - 2 * div) // 3
    colors = _cell_palette(3, 3)

    img = Image.new("RGBA", (total, total), (0, 0, 0, 0))
    for y in range(total):
        for x in range(total):
            if x < margin or y < margin or x >= margin + 3 * cell + 2 * div or y >= margin + 3 * cell + 2 * div:
                img.putpixel((x, y), ((x * 17) % 255, (y * 29) % 255, ((x + y) * 13) % 255, 0))

    draw = ImageDraw.Draw(img)
    grid_end = margin + 3 * cell + 2 * div
    draw.rectangle([margin, margin, grid_end - 1, grid_end - 1], fill=(0, 0, 0, 255))
    for r in range(3):
        for c in range(3):
            rgb = colors[r * 3 + c]
            x0 = margin + c * (cell + div)
            y0 = margin + r * (cell + div)
            draw.rectangle([x0, y0, x0 + cell - 1, y0 + cell - 1], fill=(*rgb, 255))
            accent = (max(35, rgb[0] - 40), min(245, rgb[1] + 35), max(35, rgb[2] - 30))
            draw.rectangle([x0 + 40, y0 + 40, x0 + cell - 41, y0 + cell - 41], fill=(*accent, 255))

    buf = BytesIO()
    img.save(buf, format="PNG")
    tiles = mod.slice_grid_image(buf.getvalue(), rows=3, cols=3)
    assert len(tiles) == 9
    for idx, tile_bytes in enumerate(tiles):
        with Image.open(BytesIO(validate_png(tile_bytes))) as tile_img:
            assert _near_color(tile_img.getpixel((4, 4)), colors[idx], tol=15)


def test_slice_grid_ignores_interior_uniform_sky_strips_outside_divider_windows():
    mod = _load_backfill_module()
    total = 1024
    starts = [(8, 336), (346, 678), (688, 1016)]
    colors = _cell_palette(3, 3)

    img = Image.new("RGB", (total, total), (0, 0, 0))
    draw = ImageDraw.Draw(img)
    for r in range(3):
        for c in range(3):
            rgb = colors[r * 3 + c]
            x0, x1 = starts[c]
            y0, y1 = starts[r]
            # Interior horizontal band (e.g., flat dark grass strip inside cells) away from outer edge.
            draw.rectangle([x0, y0, x1 - 1, y0 + 19], fill=rgb)
            draw.rectangle([x0, y0 + 20, x1 - 1, y0 + 44], fill=(80, 140, 70))
            draw.rectangle([x0, y0 + 45, x1 - 1, y1 - 1], fill=rgb)
            accent = (max(35, rgb[0] - 40), min(245, rgb[1] + 35), max(35, rgb[2] - 30))
            draw.rectangle([x0 + 40, y0 + 60, x1 - 41, y1 - 61], fill=accent)

    buf = BytesIO()
    img.save(buf, format="PNG")
    tiles = mod.slice_grid_image(buf.getvalue(), rows=3, cols=3)
    assert len(tiles) == 9

