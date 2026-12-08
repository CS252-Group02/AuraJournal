"""D09 regressions for corrupt legacy references and deletion boundaries."""
from uuid import UUID

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import event, select
from sqlalchemy.exc import OperationalError

from app.models import JournalEntry, JournalImage, MoodRecord, PixelArtJob, WeeklyReflection
from app.services.image_lifecycle import reconcile_images
from test_account_data import HEADERS, DAY, application, register, seed_account_data  # noqa: F401
from test_reflection_chat import PATH, payload
from test_reflection_chat_journals import JournalAssistant, set_access


@pytest.mark.parametrize('method,body', [('PATCH', {'content': 'Edited'}), ('DELETE', {})])
def test_invalid_legacy_reference_never_deletes_another_owners_file(application, method, body):
    with TestClient(application, headers=HEADERS) as alice, TestClient(application, headers=HEADERS) as bob:
        alice_id, _ = register(alice, 'alice')
        bob_id, _ = register(bob, 'bob')
        other_entry, _, other_key = seed_account_data(application, bob, bob_id)
        with application.state.session_factory() as session:
            legacy = JournalEntry(user_id=alice_id, content='Legacy')
            legacy.image = JournalImage(image_url=other_key, file_format='png')
            session.add(legacy)
            session.commit()
            entry_id, image_id = legacy.id, legacy.image.id
        response = alice.request(method, f'/api/entries/{entry_id}', json=body)
        assert response.status_code == (200 if method == 'PATCH' else 204)
        with application.state.session_factory() as session:
            assert session.get(JournalImage, image_id) is None
        media = bob.get(f'/api/entries/{other_entry}/pixel-art/content')
        assert media.status_code == 200 and media.content == b'owned test file'
        assert application.state.image_storage.path(other_key).exists()


def test_journal_delete_cleans_links_and_retry_handles_failed_file_removal(application, monkeypatch):
    application.state.reflection_chat_assistant = JournalAssistant()
    with TestClient(application, headers=HEADERS) as alice, TestClient(application, headers=HEADERS) as bob:
        owner, _ = register(alice, 'alice')
        other, _ = register(bob, 'bob')
        entry, image, key = seed_account_data(application, alice, owner)
        other_entry, _, other_key = seed_account_data(application, bob, other)
        chat = f'{PATH}/{alice.post(PATH, json={}).json()["id"]}'
        assert set_access(alice, chat, True, 0).status_code == 200
        # The shared fake routes using the first word as the journal reference.
        reply = alice.post(chat + '/turns', json=payload('Walk. Help me reflect on it.')).json()
        assert reply['sources']
        storage = application.state.image_storage
        with monkeypatch.context() as patch:
            patch.setattr(storage, 'delete', lambda _: False)
            assert alice.request('DELETE', f'/api/entries/{entry}', json={}).status_code == 204
        assert alice.get(f'/api/entries/{entry}/pixel-art/content').status_code == 404
        with application.state.session_factory() as session:
            assert session.get(JournalEntry, entry) is None
            assert session.get(JournalImage, image) is None
            for model in (MoodRecord, PixelArtJob):
                assert session.scalar(select(model).where(model.entry_id == entry)) is None
            # Saved weekly/chat text is an explicit historical snapshot. Journal
            # deletion removes source links; account deletion removes snapshots.
            assert session.get(WeeklyReflection, (owner, DAY)) is not None
        turn = alice.get(chat).json()['turns'][0]
        assert turn['sources'] == [] and turn['reply'] == reply['reply']
        assert storage.path(key).exists()
        assert reconcile_images(application.state.engine, storage) == 1
        assert reconcile_images(application.state.engine, storage) == 0
        assert not storage.path(key).exists() and storage.path(other_key).exists()
        assert alice.request('DELETE', '/api/auth/me', json={'confirmation': 'DELETE'}).status_code == 204
        with application.state.session_factory() as session:
            from app.models import ReflectionChat, ReflectionChatMessage, ReflectionChatSource
            assert session.get(WeeklyReflection, (owner, DAY)) is None
            assert session.get(ReflectionChat, UUID(chat.rsplit('/', 1)[1])) is None
            assert session.scalar(select(ReflectionChatMessage)) is None
            assert session.scalar(select(ReflectionChatSource)) is None
        assert bob.get(f'/api/entries/{other_entry}').status_code == 200
        assert storage.path(other_key).exists()


@pytest.mark.parametrize('method,body', [('PATCH', {'content': 'Edited'}), ('DELETE', {})])
def test_failed_journal_commit_keeps_database_and_image(application, method, body):
    with TestClient(application, headers=HEADERS) as client:
        owner, _ = register(client, 'rollback')
        entry, image, key = seed_account_data(application, client, owner)

        def reject_commit(session):
            session.flush()
            raise OperationalError(None, None, RuntimeError('forced rollback'))

        factory = application.state.session_factory
        event.listen(factory, 'before_commit', reject_commit)
        try:
            assert client.request(method, f'/api/entries/{entry}', json=body).status_code == 503
        finally:
            event.remove(factory, 'before_commit', reject_commit)
        with factory() as session:
            assert session.get(JournalEntry, entry).content == 'A private walk'
            assert session.get(JournalImage, image).image_url == key
        assert application.state.image_storage.path(key).exists()
