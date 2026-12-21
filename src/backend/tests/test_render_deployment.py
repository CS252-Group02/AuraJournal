from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.config import frontend_origin
from app.deployment import _client_tls
from app.main import create_app


def test_frontend_origin_uses_render_external_url_fallback(monkeypatch):
    monkeypatch.delenv("FRONTEND_ORIGIN", raising=False)
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://aurajournal.onrender.com/")
    assert frontend_origin() == "https://aurajournal.onrender.com"

    monkeypatch.setenv("FRONTEND_ORIGIN", "https://custom.example.com/")
    assert frontend_origin() == "https://custom.example.com"


def test_spa_serving_from_frontend_dist_dir(tmp_path, monkeypatch, migrated_engine):
    dist = tmp_path / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    (dist / "index.html").write_text(
        "<!doctype html><html><head><script>console.log('theme')</script></head><body>ok</body></html>",
        encoding="utf-8",
    )
    (assets / "app.js").write_text("console.log('app');", encoding="utf-8")

    monkeypatch.setenv("FRONTEND_DIST_DIR", str(dist))
    monkeypatch.setenv("PIXEL_ART_WORKER_ENABLED", "false")
    app = create_app(str(migrated_engine.url))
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


def test_client_tls_reads_psycopg_ssl_in_use():
    conn_true = SimpleNamespace(connection=SimpleNamespace(driver_connection=SimpleNamespace(pgconn=SimpleNamespace(ssl_in_use=1))))
    conn_false = SimpleNamespace(connection=SimpleNamespace(driver_connection=SimpleNamespace(pgconn=SimpleNamespace(ssl_in_use=0))))
    conn_missing = SimpleNamespace(connection=SimpleNamespace())
    assert _client_tls(conn_true) is True
    assert _client_tls(conn_false) is False
    assert _client_tls(conn_missing) is False
