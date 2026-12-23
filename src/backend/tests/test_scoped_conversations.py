from fastapi.testclient import TestClient
import pytest
from test_account_data import HEADERS, register
from test_api import application_for
from test_reflection_chat_journals import JournalAssistant, write_journal
from test_reflection_chat import PATH, payload

@pytest.mark.parametrize('kind', ['entry', 'day', 'week'])
def test_scoped_conversation_reuses_owner_context_and_never_reads_other_dates(migrated_engine, kind):
    app = application_for(migrated_engine)
    assistant = JournalAssistant()
    app.state.reflection_chat_assistant = assistant
    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        register(alice, 'alice'); register(bob, 'bob')
        entry = write_journal(alice, 'I ran by the harbor.', '2024-02-29')
        write_journal(alice, 'A different harbor.', '2024-03-10')
        foreign = write_journal(bob, 'Another owner harbor.', '2024-02-29')
        key = entry if kind == 'entry' else '2024-02-29' if kind == 'day' else '2024-02-26'
        body = {'context': f'{kind}:{key}', 'journal_access_acknowledged': True}
        lookup = {'context': body['context']}
        assert alice.get(PATH, params=lookup).json()['chats'] == []
        first = alice.post(PATH, json=body)
        assert first.status_code == 201, first.text
        assert alice.post(PATH, json=body).json()['id'] == first.json()['id']
        assert first.json()['context'] == body['context']
        alice.post(PATH, json={'journal_access_acknowledged': True})
        assert alice.get(PATH, params=lookup).json()['chats'] == [first.json()]
        assert bob.get(PATH, params=lookup).json()['chats'] == []
        path = PATH + '/' + first.json()['id']
        assert bob.get(path).status_code == 404
        response = alice.post(path + '/turns', json=payload('Harbor on 2024-03-10'))
        assert response.status_code == 200, response.text
        assert {s['id'] for s in assistant.generated[-1]} == {entry}
        assert bob.post(PATH, json={'context': 'entry:' + entry}).status_code == 404
        assert alice.post(PATH, json={'context': 'entry:' + foreign}).status_code == 404

@pytest.mark.parametrize('context', ['week:2024-02-29', 'day:2024-02-30', 'entry:bad', 'all:anything'])
def test_invalid_scopes_rejected(migrated_engine, context):
    app = application_for(migrated_engine)
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        assert client.post(PATH, json={'context': context}).status_code == 422


def test_deleted_entry_context_never_broadens_to_other_journals(migrated_engine):
    app = application_for(migrated_engine)
    app.state.reflection_chat_assistant = JournalAssistant()
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        entry = write_journal(client)
        write_journal(client, 'Other saved content.')
        chat = client.post(PATH, json={'context': 'entry:' + entry, 'journal_access_acknowledged': True}).json()
        assert client.delete('/api/entries/' + entry, headers={'Content-Type': 'application/json'}).status_code == 204
        result = client.post(PATH + '/' + chat['id'] + '/turns', json=payload('Harbor.'))
        assert result.status_code == 409
        assert not app.state.reflection_chat_assistant.generated


def test_empty_day_keeps_its_scope_and_uses_no_unrelated_evidence(migrated_engine):
    app = application_for(migrated_engine)
    app.state.reflection_chat_assistant = JournalAssistant()
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice'); write_journal(client)
        chat = client.post(PATH, json={'context': 'day:2024-03-01', 'journal_access_acknowledged': True}).json()
        result = client.post(PATH + '/' + chat['id'] + '/turns', json=payload('Harbor.'))
        assert result.status_code == 200, result.text
        assert result.json()['sources'] == []
        assert not app.state.reflection_chat_assistant.generated
        assert client.get(PATH + '/' + chat['id']).json()['chat']['context'] == 'day:2024-03-01'
