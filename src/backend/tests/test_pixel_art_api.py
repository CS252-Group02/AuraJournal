import asyncio
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import JournalEntry, JournalImage, User
from app.services.image_lifecycle import GenerationConflict, generation_locks, reconcile_images
from app.services.image_storage import ImageStorage
from app.services.pixel_jobs import run_pixel_job_once, schedule_pixel_art
from app.services.pixel_art import SignificantMoment
from test_api import app, application_for, request  # noqa: F401
from test_pixellab import png


def test_database_owner_deletion_leaves_file_for_safe_reconciliation(pixel_app):
    app = pixel_app
    entry = create(app)
    assert generate(app, entry).status_code == 200
    with Session(app.state.engine) as session:
        key = session.scalar(select(JournalImage.image_url))
        session.delete(session.get(User, app.user_id))
        session.commit()
        assert session.scalar(select(JournalImage.id)) is None
    assert app.state.image_storage.read(key) is not None
    assert reconcile_images(app.state.engine, app.state.image_storage) == 1
    assert app.state.image_storage.read(key) is None


@pytest.fixture
def pixel_app(app, tmp_path):
    app.state.pixel_art_enabled = True
    app.state.pixel_worker_enabled = True
    app.state.image_storage = ImageStorage(tmp_path)
    app.state.moment_extractor = SimpleNamespace(extract=Mock(return_value=SignificantMoment(
        kind="grounded", moment="Finished homework", evidence="homework",
        scene="A person completing a homework exercise.",
    )))
    app.state.pixellab_client = SimpleNamespace(generate=Mock(return_value=png()))
    return app


def call(app, method, path, **kwargs):
    return asyncio.run(request(app, method, path, **kwargs))


def create(app, content="I finished homework. Tomorrow I might visit a friend."):
    response = call(app, "POST", "/api/entries", json={"content": content})
    assert response.status_code == 201
    entry = response.json()
    with Session(app.state.engine) as session:
        schedule_pixel_art(session, session.get(JournalEntry, UUID(entry["id"])), enabled=app.state.pixel_art_enabled)
        session.commit()
    return entry


def path(entry):
    return f"/api/entries/{entry['id']}/pixel-art"


def assert_no_files(app):
    assert not list(app.state.image_storage.root.rglob("*.png"))
    assert not list(app.state.image_storage.root.rglob("*.tmp"))
    with Session(app.state.engine) as session:
        assert session.scalar(select(JournalImage.id)) is None


def test_generation_association_retrieval_and_duplicate(pixel_app):
    app = pixel_app
    entry = create(app)
    result = generate(app, entry)
    assert result.status_code == 200
    data = result.json()
    assert data["entry_id"] == entry["id"]
    assert "representation" not in data  # Retrieval does not claim a grounded scene.
    assert data["image"]["file_format"] == "png"
    assert data["image"]["width"] == data["image"]["height"] == 128
    assert "image_url" not in result.text and str(app.state.image_storage.root) not in result.text
    with Session(app.state.engine) as session:
        image = session.scalar(select(JournalImage).where(JournalImage.entry_id == UUID(entry["id"])))
        assert str(image.id) == data["image"]["id"]
        assert app.state.image_storage.read(image.image_url) == png()
    meta = call(app, "GET", path(entry))
    assert meta.status_code == 200 and meta.json()["image"] == data["image"]
    content = call(app, "GET", data["image"]["content_url"])
    assert content.status_code == 200 and content.content == png()
    assert content.headers["content-type"] == "image/png"
    assert content.headers["cache-control"] == "no-store"
    duplicate = call(app, "POST", path(entry), json={})
    assert duplicate.status_code == 200
    assert duplicate.json()["image"] == data["image"]
    app.state.pixellab_client.generate.assert_called_once()
    prompt = app.state.pixellab_client.generate.call_args.args[0]
    assert entry["content"] not in prompt and "Tomorrow" not in prompt
    assert call(app, "GET", "/api/entries").json() == [entry]


@pytest.mark.parametrize("method,suffix", [("POST", ""), ("GET", ""), ("GET", "/content")])
def test_ownership_and_authentication(pixel_app, method, suffix):
    app = pixel_app
    own = create(app)
    with Session(app.state.engine) as session:
        foreign = JournalEntry(user=User(email="foreign-image@example.test", password_hash="!disabled"), content="private")
        session.add(foreign)
        session.commit()
        foreign_id = foreign.id
    for identifier in (foreign_id, uuid4()):
        response = call(app, method, f"/api/entries/{identifier}/pixel-art{suffix}", **({"json": {}} if method == "POST" else {}))
        assert response.status_code == 404
    anonymous = application_for(app.state.engine)
    response = call(anonymous, method, path(own) + suffix, **({"json": {}} if method == "POST" else {}))
    assert response.status_code == 401
    app.state.pixellab_client.generate.assert_not_called()


def test_recent_images_use_authenticated_owner_and_private_content_urls(pixel_app):
    app = pixel_app
    entry = create(app)
    generated = generate(app, entry)
    assert generated.status_code == 200
    url = "/api/entries/pixel-art/recent?as_of=" + entry["journal_date"]
    response = call(app, "GET", url)
    assert response.status_code == 200
    assert response.json() == [{
        "journal_date": entry["journal_date"], "entry_id": entry["id"],
        "image": generated.json()["image"],
    }]
    assert response.headers["cache-control"] == "no-store"
    anonymous = application_for(app.state.engine)
    assert call(anonymous, "GET", url).status_code == 401
    assert call(app, "GET", "/api/entries/pixel-art/recent?as_of=invalid").status_code == 422
    assert call(app, "DELETE", "/api/entries/" + entry["id"], json={}).status_code == 204
    assert call(app, "GET", url).json() == []


@pytest.mark.parametrize("payload", [{"user_id": str(uuid4())}, {"prompt": "client scene"}, {"force": True}])
def test_generation_accepts_no_client_identity_or_prompt(pixel_app, payload):
    entry = create(pixel_app)
    assert call(pixel_app, "POST", path(entry), json=payload).status_code == 422
    pixel_app.state.pixellab_client.generate.assert_not_called()


def test_browser_protection_and_missing_metadata(pixel_app):
    entry = create(pixel_app)
    assert call(pixel_app, "GET", path(entry)).status_code == 404
    assert call(pixel_app, "GET", path(entry) + "/content").status_code == 404
    assert call(pixel_app, "POST", path(entry), json={}, headers={}).status_code == 403
    assert call(pixel_app, "POST", path(entry), json={}, headers={
        "Origin": "http://localhost:5173", "X-AuraJournal-CSRF": "1", "Content-Type": "text/plain",
    }).status_code == 415


def test_journaling_works_with_generation_disabled(pixel_app):
    pixel_app.state.pixel_art_enabled = False
    entry = create(pixel_app)
    assert call(pixel_app, "POST", path(entry), json={}).status_code == 503
    assert call(pixel_app, "GET", "/api/entries").json() == [entry]
    pixel_app.state.moment_extractor.extract.assert_not_called()


@pytest.mark.parametrize("method,content", [("PATCH", "different"), ("DELETE", None), ("PATCH", "same")])
def test_edit_delete_consistency(pixel_app, method, content):
    app = pixel_app
    entry = create(app)
    assert generate(app, entry).status_code == 200
    body = {"content": entry["content"] if content == "same" else content} if method == "PATCH" else {}
    response = call(app, method, f"/api/entries/{entry['id']}", json=body)
    assert response.status_code == (200 if method == "PATCH" else 204)
    if content == "same":
        assert call(app, "GET", path(entry)).status_code == 200
    else:
        assert call(app, "GET", path(entry)).status_code == 404
        assert_no_files(app)


def test_no_idle_transaction_while_providers_run(pixel_app):
    app = pixel_app
    entry = create(app)

    def check_transactions(*args):
        with app.state.engine.connect() as connection:
            count = connection.scalar(text("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND usename = current_user AND state = 'idle in transaction'"))
            assert count == 0
        return png()

    app.state.pixellab_client.generate.side_effect = check_transactions
    assert generate(app, entry).status_code == 200


def test_reconciliation_removes_orphans_and_skips_active_and_referenced(pixel_app):
    app = pixel_app
    entry = create(app)
    assert generate(app, entry).status_code == 200
    storage = app.state.image_storage
    orphan_entry = uuid4()
    orphan = storage.save(orphan_entry, uuid4(), png())
    abandoned = storage.path(f"pixel-art/{uuid4()}/{uuid4()}.png").with_suffix(".tmp")
    abandoned.parent.mkdir(parents=True)
    abandoned.write_bytes(b"partial")
    with generation_locks(app.state.engine, orphan_entry):
        assert reconcile_images(app.state.engine, storage) == 1
        assert storage.read(orphan) is not None
    assert not abandoned.exists()
    assert reconcile_images(app.state.engine, storage) == 1
    assert storage.read(orphan) is None
    assert call(app, "GET", path(entry) + "/content").status_code == 200


def test_reconciliation_cleans_stale_temporary_sibling_of_saved_image(pixel_app):
    entry = create(pixel_app)
    assert generate(pixel_app, entry).status_code == 200
    storage = pixel_app.state.image_storage
    with Session(pixel_app.state.engine) as session:
        key = session.scalar(select(JournalImage.image_url))
    temporary = storage.path(key).with_suffix(".tmp")
    temporary.write_bytes(b"abandoned partial image")
    with generation_locks(pixel_app.state.engine, UUID(entry["id"])):
        assert reconcile_images(pixel_app.state.engine, storage) == 0
        assert temporary.exists()
    assert reconcile_images(pixel_app.state.engine, storage) == 1
    assert not temporary.exists()
    assert storage.read(key) == png()


def test_failed_postcommit_cleanup_is_recoverable(pixel_app, monkeypatch):
    app = pixel_app
    entry = create(app)
    assert generate(app, entry).status_code == 200
    original = app.state.image_storage.delete
    monkeypatch.setattr(app.state.image_storage, "delete", lambda key: False)
    assert call(app, "DELETE", f"/api/entries/{entry['id']}", json={}).status_code == 204
    assert call(app, "GET", path(entry) + "/content").status_code == 404
    monkeypatch.setattr(app.state.image_storage, "delete", original)
    assert reconcile_images(app.state.engine, app.state.image_storage) == 1
    assert_no_files(app)


@pytest.mark.parametrize("change_text", [False, True])
def test_date_edit_preserves_image_unless_text_also_changes(pixel_app, change_text):
    app = pixel_app
    entry = create(app)
    generated = generate(app, entry)
    assert generated.status_code == 200
    content_url = generated.json()["image"]["content_url"]
    payload = {"journal_date": "2024-02-29"}
    if change_text:
        payload["content"] = "A different experience."
    updated = call(app, "PATCH", f"/api/entries/{entry['id']}", json=payload)
    assert updated.status_code == 200
    assert updated.json()["journal_date"] == "2024-02-29"
    assert updated.json()["created_at"] == entry["created_at"]
    image = call(app, "GET", content_url)
    if change_text:
        assert image.status_code == 404
        assert_no_files(app)
    else:
        assert image.status_code == 200
        assert image.content == png()
        assert call(app, "GET", path(entry)).json()["image"] == generated.json()["image"]
    app.state.pixellab_client.generate.assert_called_once()


def test_locks_release_on_failure_without_leaking_into_pool(pixel_app):
    entry_id = uuid4()
    with pytest.raises(RuntimeError):
        with generation_locks(pixel_app.state.engine, entry_id):
            with pytest.raises(GenerationConflict):
                with generation_locks(pixel_app.state.engine, entry_id):
                    pytest.fail("Second connection must not acquire the entry lock")
            raise RuntimeError("failed request")
    with pixel_app.state.engine.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND database = (SELECT oid FROM pg_database WHERE datname = current_database())")) == 0


def generate(app, entry):
    assert run_pixel_job_once(app.state)
    return call(app, "POST", path(entry), json={})
