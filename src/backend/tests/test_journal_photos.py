from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import JournalPhoto
from test_api import application_for
from test_account_data import HEADERS, register


def png():
    stream = BytesIO()
    exif = Image.Exif()
    exif[270] = "Private camera description"
    Image.new("RGB", (1800, 900), "blue").save(stream, "PNG", exif=exif)
    return stream.getvalue()


def test_photo_upload_replace_and_account_isolation(migrated_engine):
    app = application_for(migrated_engine)
    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        register(alice, "alice")
        register(bob, "bob")
        entry = alice.post("/api/entries", json={"content": "A saved day."}).json()
        journal = f"/api/entries/{entry['id']}"
        photo_id = uuid4()
        photo = f"{journal}/photos/{photo_id}"
        image = png()
        media = {"Content-Type": "image/png"}
        assert bob.post(photo, content=image, headers=media).status_code == 404
        assert alice.post(photo, content=image, headers={**media, "X-AuraJournal-CSRF": "0"}).status_code == 403
        assert alice.post(photo, content=b"not an image", headers=media).status_code == 422
        assert alice.post(photo, content=b"x" * (5 * 1024 * 1024 + 1), headers=media).status_code == 413
        first = alice.post(photo, content=image, headers=media)
        assert first.status_code == 201
        assert alice.post(photo, content=image, headers=media).json() == first.json()
        assert alice.get(journal).json()["photos"] == [first.json()]
        assert bob.get(photo + "/content").status_code == 404
        assert bob.patch(photo, content=image, headers=media).status_code == 404
        assert bob.request("DELETE", photo, json={}).status_code == 404
        full = alice.get(photo + "/content")
        assert full.headers["cache-control"] == "no-store"
        assert full.headers["content-type"] == "image/jpeg"
        with Image.open(BytesIO(full.content)) as normalized:
            assert normalized.size == (1600, 800)
            assert not normalized.getexif()
        with Image.open(BytesIO(alice.get(photo + "/thumbnail").content)) as small:
            assert small.size == (320, 160)
        assert alice.patch(photo, content=b"bad replacement", headers=media).status_code == 422
        assert alice.get(photo + "/content").content == full.content
        replacement = alice.patch(photo, content=image, headers=media)
        assert replacement.status_code == 200
        assert replacement.json()["revision"] != first.json()["revision"]
        assert alice.patch(journal, json={"content": "Updated journal."}).json()["photos"] == [replacement.json()]
        assert alice.request("DELETE", "/api/auth/me", json={"confirmation": "DELETE"}).status_code == 204
    with Session(migrated_engine) as session:
        assert session.get(JournalPhoto, photo_id) is None


def test_concurrent_uploads_keep_four_photo_limit(migrated_engine):
    app = application_for(migrated_engine)
    with TestClient(app, headers=HEADERS) as client:
        register(client, "alice")
        entry = client.post("/api/entries", json={"content": "Several views."}).json()
        journal = f"/api/entries/{entry['id']}"
        image = png()

        def add_photo(_):
            return client.post(f"{journal}/photos/{uuid4()}", content=image,
                               headers={"Content-Type": "image/png"}).status_code

        with ThreadPoolExecutor(max_workers=5) as pool:
            assert sorted(pool.map(add_photo, range(5))) == [201, 201, 201, 201, 409]
        photos = client.get(journal).json()["photos"]
        assert len(photos) == 4
        assert client.request("DELETE", f"{journal}/photos/{photos[0]['id']}", json={}).status_code == 204
        assert client.get(journal).json()["photos"] == photos[1:]
        assert client.request("DELETE", journal, json={}).status_code == 204
    with Session(migrated_engine) as session:
        count = session.scalar(select(func.count()).select_from(JournalPhoto).where(
            JournalPhoto.entry_id == UUID(entry["id"]),
        ))
        assert count == 0
