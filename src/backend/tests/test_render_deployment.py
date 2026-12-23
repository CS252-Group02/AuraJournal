from datetime import date, datetime, timezone
import os
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
from uuid import uuid4

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.auth import password_hasher
from app import render_start
from app.config import frontend_origin
from app.deployment import _client_tls
from app.main import create_app
from app.models import JournalEntry, JournalImage, JournalImageBlob, User


def test_render_start_migrates_before_uvicorn_and_unsets_migration_url(monkeypatch):
    migration_url = "postgresql://migration-owner@example.test/aurajournal"
    calls = []

    def run_migration(command, *, check):
        calls.append(("migration", command, os.environ.get("MIGRATION_DATABASE_URL"), check))

    def start_server(program, arguments):
        calls.append(("server", program, arguments, os.environ.get("MIGRATION_DATABASE_URL")))

    monkeypatch.setenv("MIGRATION_DATABASE_URL", migration_url)
    monkeypatch.setenv("PORT", "12345")
    monkeypatch.setattr(render_start.subprocess, "run", run_migration)
    monkeypatch.setattr(render_start.os, "execvp", start_server)

    render_start.main()

    assert calls[0] == (
        "migration",
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        migration_url,
        True,
    )
    assert calls[1][0:2] == ("server", "uvicorn")
    assert calls[1][2][calls[1][2].index("--port") + 1] == "12345"
    assert calls[1][3] is None


def test_render_start_refuses_missing_migration_url(monkeypatch):
    monkeypatch.delenv("MIGRATION_DATABASE_URL", raising=False)

    with pytest.raises(SystemExit, match="MIGRATION_DATABASE_URL is required"):
        render_start.main()


def test_render_start_does_not_start_server_if_migration_fails(monkeypatch):
    server_started = []
    monkeypatch.setenv("MIGRATION_DATABASE_URL", "postgresql://migration-owner@example.test/aurajournal")

    def fail_migration(command, *, check):
        raise subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(render_start.subprocess, "run", fail_migration)
    monkeypatch.setattr(render_start.os, "execvp", lambda *args: server_started.append(args))

    with pytest.raises(subprocess.CalledProcessError):
        render_start.main()

    assert server_started == []


def test_frontend_origin_uses_render_external_url_fallback(monkeypatch):
    monkeypatch.delenv("FRONTEND_ORIGIN", raising=False)
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://aurajournal.onrender.com/")
    assert frontend_origin() == "https://aurajournal.onrender.com"

    monkeypatch.setenv("FRONTEND_ORIGIN", "https://custom.example.com/")
    assert frontend_origin() == "https://custom.example.com"


def test_spa_serving_from_frontend_dist_dir(tmp_path, monkeypatch, database_url):
    dist = tmp_path / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    (dist / "index.html").write_text(
        "<!doctype html><html><head><script>console.log('theme')</script></head><body>ok</body></html>",
        encoding="utf-8",
    )
    (assets / "app.js").write_text("console.log('app');", encoding="utf-8")

    schema = f"spa_{uuid4().hex[:12]}"
    url = _migrate_schema(database_url, schema)
    monkeypatch.setenv("FRONTEND_DIST_DIR", str(dist))
    monkeypatch.setenv("PIXEL_ART_WORKER_ENABLED", "false")
    try:
        app = create_app(url)
        with TestClient(app) as client:
            root = client.get("/")
            assert root.status_code == 200
            assert "<body>ok</body>" in root.text
            assert "sha256-" in root.headers.get("content-security-policy", "")
            assert root.headers.get("cache-control") == "no-store"

            spa = client.get("/history")
            assert spa.status_code == 200
            assert "<body>ok</body>" in spa.text

            asset = client.get("/assets/app.js")
            assert asset.status_code == 200
            assert asset.headers.get("cache-control") == "public, max-age=31536000, immutable"

            missing_api = client.get("/api/nonexistent")
            assert missing_api.status_code == 404
            assert missing_api.json() == {"detail": "Not Found"}
    finally:
        _drop_schema(database_url, schema)


def test_client_tls_reads_psycopg_ssl_in_use():
    conn_true = SimpleNamespace(connection=SimpleNamespace(driver_connection=SimpleNamespace(pgconn=SimpleNamespace(ssl_in_use=1))))
    conn_false = SimpleNamespace(connection=SimpleNamespace(driver_connection=SimpleNamespace(pgconn=SimpleNamespace(ssl_in_use=0))))
    conn_missing = SimpleNamespace(connection=SimpleNamespace())
    assert _client_tls(conn_true) is True
    assert _client_tls(conn_false) is False
    assert _client_tls(conn_missing) is False


def test_preserve_existing_images_on_edit_keeps_artwork(tmp_path, monkeypatch, database_url):
    from test_pixellab import png

    schema = f"preserve_{uuid4().hex[:12]}"
    url = _migrate_schema(database_url, schema)
    monkeypatch.setenv("FRONTEND_ORIGIN", "http://localhost:5173")
    monkeypatch.setenv("PIXEL_ART_WORKER_ENABLED", "false")
    monkeypatch.setenv("PIXELLAB_ENABLED", "false")
    monkeypatch.setenv("JOURNAL_IMAGE_STORAGE_DIR", str(tmp_path / "images"))
    monkeypatch.setenv("PRESERVE_EXISTING_IMAGES_ON_EDIT", "true")

    try:
        app = create_app(url)
        SessionLocal = app.state.session_factory
        entry_id = uuid4()
        image_id = uuid4()
        with SessionLocal() as session:
            user = User(email="keep@example.com", password_hash=password_hasher.hash("keep-artwork-pass-123"))
            session.add(user)
            session.flush()
            entry = JournalEntry(id=entry_id, user_id=user.id, category="work", content="Original text", journal_date=date(2026, 12, 20))
            session.add(entry)
            session.flush()
            key = app.state.image_storage.save(entry_id, image_id, png())
            session.add(JournalImage(id=image_id, entry_id=entry_id, image_url=key, file_format="png"))
            session.commit()

        headers = {"Origin": "http://localhost:5173", "X-AuraJournal-CSRF": "1"}
        with TestClient(app) as client:
            login_res = client.post("/api/auth/login", json={"email": "keep@example.com", "password": "keep-artwork-pass-123"}, headers=headers)
            assert login_res.status_code == 200
            patch_res = client.patch(f"/api/entries/{entry_id}", json={"content": "Updated text"}, headers=headers)
            assert patch_res.status_code == 200
            assert app.state.image_storage.exists(key) is True
            img_res = client.get(f"/api/entries/{entry_id}/pixel-art/content")
            assert img_res.status_code == 200
            assert img_res.content == png()

        with SessionLocal() as session:
            assert session.scalar(select(JournalImage).where(JournalImage.entry_id == entry_id)) is not None

        # Default behavior (false) still removes the stale image on content edit.
        monkeypatch.setenv("PRESERVE_EXISTING_IMAGES_ON_EDIT", "false")
        app_default = create_app(url)
        with TestClient(app_default) as client:
            login_res = client.post("/api/auth/login", json={"email": "keep@example.com", "password": "keep-artwork-pass-123"}, headers=headers)
            assert login_res.status_code == 200
            patch_res = client.patch(f"/api/entries/{entry_id}", json={"content": "Updated again"}, headers=headers)
            assert patch_res.status_code == 200
            assert app_default.state.image_storage.exists(key) is False
    finally:
        _drop_schema(database_url, schema)


def _migrate_schema(base_url: str, schema: str) -> str:
    url = make_url(base_url).set(query={"options": f"-csearch_path={schema}"}).render_as_string(hide_password=False)
    engine = create_engine(url, isolation_level="AUTOCOMMIT")
    with engine.connect() as c:
        c.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
    engine.dispose()
    mig_engine = create_engine(url)
    try:
        with mig_engine.begin() as c:
            c.exec_driver_sql(f'SET LOCAL search_path TO "{schema}"')
            cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            cfg.attributes["connection"] = c
            command.upgrade(cfg, "head")
    finally:
        mig_engine.dispose()
    return url


def _drop_schema(base_url: str, schema: str):
    engine = create_engine(base_url, isolation_level="AUTOCOMMIT")
    try:
        with engine.connect() as c:
            c.exec_driver_sql(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
    finally:
        engine.dispose()


def test_sync_demo_refuses_reset_with_existing_images_and_merges_additively(tmp_path, database_url):
    from test_pixellab import png

    src_schema = f"sync_src_{uuid4().hex[:12]}"
    dst_schema = f"sync_dst_{uuid4().hex[:12]}"
    src_url = _migrate_schema(database_url, src_schema)
    dst_url = _migrate_schema(database_url, dst_schema)
    img_dir = tmp_path / "var-images"
    email = "roommates.demo2026@gmail.com"
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    try:
        src_engine = create_engine(src_url)
        dst_engine = create_engine(dst_url)
        e1, e2 = uuid4(), uuid4()
        src_img1, src_img2, dst_img1 = uuid4(), uuid4(), uuid4()
        src_key1 = f"pixel-art/{e1}/{src_img1}.png"
        src_key2 = f"pixel-art/{e2}/{src_img2}.png"
        dst_key1 = f"pixel-art/{e1}/{dst_img1}.png"
        (img_dir / "pixel-art" / str(e1)).mkdir(parents=True)
        (img_dir / "pixel-art" / str(e2)).mkdir(parents=True)
        (img_dir / src_key1).write_bytes(b"src-new-1")
        (img_dir / src_key2).write_bytes(png())

        with Session(src_engine) as s:
            u = User(id=uuid4(), email=email, password_hash="!disabled", created_at=now, updated_at=now)
            s.add(u)
            s.flush()
            s.add_all([
                JournalEntry(id=e1, user_id=u.id, category="work", title="One", content="First", journal_date=date(2026, 12, 1), created_at=now, updated_at=now),
                JournalEntry(id=e2, user_id=u.id, category="work", title="Two", content="Second", journal_date=date(2026, 12, 2), created_at=now, updated_at=now),
            ])
            s.flush()
            s.add_all([
                JournalImage(id=src_img1, entry_id=e1, image_url=src_key1, file_format="png", created_at=now),
                JournalImage(id=src_img2, entry_id=e2, image_url=src_key2, file_format="png", created_at=now),
            ])
            s.commit()

        with Session(dst_engine) as d:
            u_dst = User(id=uuid4(), email=email, password_hash="!disabled", created_at=now, updated_at=now)
            d.add(u_dst)
            d.flush()
            d.add(JournalEntry(id=e1, user_id=u_dst.id, category="work", title="One", content="First", journal_date=date(2026, 12, 1), created_at=now, updated_at=now))
            d.flush()
            d.add(JournalImage(id=dst_img1, entry_id=e1, image_url=dst_key1, file_format="png", created_at=now))
            d.add(JournalImageBlob(storage_key=dst_key1, data=b"keep-me", created_at=now))
            d.commit()

        script = Path(__file__).resolve().parents[3] / "scripts" / "sync-demo-to-remote.py"
        env = {
            **os.environ,
            "DATABASE_URL": src_url,
            "TARGET_DATABASE_URL": dst_url,
            "JOURNAL_IMAGE_STORAGE_DIR": str(img_dir),
        }
        blocked = subprocess.run([sys.executable, str(script), "--reset"], env=env, capture_output=True, text=True)
        assert blocked.returncode != 0
        assert "Refusing --reset" in blocked.stderr

        merged = subprocess.run([sys.executable, str(script)], env=env, capture_output=True, text=True)
        assert merged.returncode == 0, merged.stderr
        assert "images_added=1" in merged.stdout
        assert "images_skipped_existing=1" in merged.stdout

        with Session(dst_engine) as d:
            assert d.scalar(select(JournalImageBlob.data).where(JournalImageBlob.storage_key == dst_key1)) == b"keep-me"
            assert d.scalar(select(JournalImageBlob.data).where(JournalImageBlob.storage_key == src_key2)) == png()
        src_engine.dispose()
        dst_engine.dispose()
    finally:
        _drop_schema(database_url, src_schema)
        _drop_schema(database_url, dst_schema)


def test_seed_demo_year_refuses_reset_when_images_exist(database_url):
    schema = f"seed_guard_{uuid4().hex[:12]}"
    url = _migrate_schema(database_url, schema)
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    try:
        engine = create_engine(url)
        with Session(engine) as s:
            u = User(id=uuid4(), email="roommates.demo2026@gmail.com", password_hash="!disabled", created_at=now, updated_at=now)
            s.add(u)
            s.flush()
            e = JournalEntry(id=uuid4(), user_id=u.id, category="work", content="Keep image", journal_date=date(2026, 12, 1), created_at=now, updated_at=now)
            s.add(e)
            s.flush()
            img_id = uuid4()
            s.add(JournalImage(id=img_id, entry_id=e.id, image_url=f"pixel-art/{e.id}/{img_id}.png", file_format="png", created_at=now))
            s.commit()
        engine.dispose()

        script = Path(__file__).resolve().parents[3] / "scripts" / "seed-demo-year.py"
        blocked = subprocess.run(
            [sys.executable, str(script), "--reset"],
            env={**os.environ, "DATABASE_URL": url},
            capture_output=True,
            text=True,
        )
        assert blocked.returncode != 0
        assert "Refusing --reset" in blocked.stderr

        remote_blocked = subprocess.run(
            [sys.executable, str(script), "--reset"],
            env={**os.environ, "DATABASE_URL": "postgresql+psycopg://u:p@db.example.com:5432/app"},
            capture_output=True,
            text=True,
        )
        assert remote_blocked.returncode != 0
        assert "non-local DATABASE_URL" in remote_blocked.stderr
    finally:
        _drop_schema(database_url, schema)
