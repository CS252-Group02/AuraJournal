import json
from datetime import datetime, timezone
from types import SimpleNamespace

from fastapi.testclient import TestClient
import pytest

from app.services.reflection_chat import ReflectionChatAssistant
from app.services.reflection_support import BOUNDARY_COPY, CHAT_REPLY_COPY
from test_account_data import HEADERS, register
from test_api import application_for
from test_reflection_chat import CONFIRMED, PATH, payload
from test_reflection_chat_journals import set_access, write_journal


class CapturingGroq:
    def __init__(self):
        self.requests = []
        self.routing = {'outcome': 'reflection'}
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, messages, **kwargs):
        data = json.loads(messages[1]['content'])
        self.requests.append(data)
        if 'candidate_reply' in data:
            result = {'approved': True}
        elif 'journal_excerpts' in data:
            result = {'reply': 'What detail would you like to revisit?',
                      'source_ids': [source['id'] for source in data['journal_excerpts'][:1]]}
        else:
            result = self.routing
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(result)))])


def chat_path(client, *, confirmed=True):
    response = client.post(PATH, json=CONFIRMED if confirmed else {})
    assert response.status_code == 201
    return f'{PATH}/{response.json()["id"]}'


def test_journal_topics_weekly_recap_and_follow_up(migrated_engine, monkeypatch):
    from app.routers import reflection_chat as routes

    monkeypatch.setattr(routes, 'utcnow', lambda: datetime(2024, 3, 3, 17, 30, tzinfo=timezone.utc))
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)

    def send(path, message, revision, *, previous=False, zone='Asia/Bangkok', locale='en'):
        transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup', 'reference': message,
                             'search_context': 'previous_user_message' if previous else 'current_message'}
        result = alice.post(path + '/turns', json={**payload(message, revision, locale), 'timezone': zone})
        assert result.status_code == 200, result.text
        return result.json()

    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        register(alice, 'alice')
        register(bob, 'bob')
        noodles = write_journal(alice, 'Mình tập nấu mì với em gái.', '2024-02-26')
        running = write_journal(alice, 'I ran before breakfast.', '2024-03-03')
        prior_sunday = write_journal(alice, 'I baked bread.', '2024-02-25')
        write_journal(bob, 'I made noodles after cycling.', '2024-03-03')
        path = chat_path(alice, confirmed=False)
        assert alice.post(path + '/turns', json=payload('Have I written about noodles?')).status_code == 409
        assert not transport.requests
        assert set_access(alice, path, True, 0).status_code == 200
        assert send(path, 'Have I written about noodles?', 0)['sources'][0]['entry_id'] == noodles
        running_query = 'Have I written about running?'
        assert send(path, running_query, 1)['sources'][0]['entry_id'] == running
        current = send(path, '?', 2, previous=True)
        assert current['sources'][0]['entry_id'] == running
        assert transport.requests[-3]['history'] == [{'message': running_query, 'reply': ''}]
        assert transport.requests[-2]['journal_query'] == running_query
        assert all('history' not in step for step in transport.requests[-2:])

        sent = len(transport.requests)
        empty = send(path, 'Any entry about cycling?', 3)
        assert empty['reply'] == CHAT_REPLY_COPY['en']['journal_empty'] and empty['sources'] == []
        assert len(transport.requests) == sent + 1
        assert send(path, 'What did I do last week?', 4)['sources'][0]['entry_id'] == running
        assert {source['id'] for source in transport.requests[-2]['journal_excerpts']} == {noodles, running}
        assert send(path, 'Tuần trước mình làm gì?', 5, zone='UTC', locale='vi')['sources'][0]['entry_id'] == prior_sunday
        assert bob.get(path).status_code == 404


@pytest.mark.parametrize('message', [
    'How do I solve a recursive factorial coding problem in Python?',
    'Tell me the history of chess.',
    'Did I say noodles?',
])
def test_non_journal_requests_skip_retrieval_and_generation(migrated_engine, monkeypatch, message):
    def unexpected_lookup(*args, **kwargs):
        pytest.fail('An off-topic request must not search journals.')

    monkeypatch.setattr('app.routers.reflection_chat.retrieve_reflection_journals', unexpected_lookup)
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    transport.routing = {'outcome': 'out_of_scope', 'intent': 'reflect'}
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        path = chat_path(client)
        response = client.post(path + '/turns', json=payload(message))
        assert response.status_code == 200
        turn = response.json()
        assert (turn['outcome'], turn['reply'], turn['sources']) == (
            'out_of_scope', BOUNDARY_COPY['en']['out_of_scope'], [],
        )
        expected = [] if message == 'Did I say noodles?' else [{'message': message, 'history': [], 'locale': 'en'}]
        assert transport.requests == expected


def test_follow_up_does_not_reuse_an_invalidated_citation(migrated_engine):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        path = chat_path(client)
        entry = write_journal(client)
        transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup', 'reference': 'harbor'}
        assert client.post(path + '/turns', json=payload('Any entries about the harbor?')).json()['sources']
        assert client.patch(f'/api/entries/{entry}', json={'content': 'I walked by the harbor and took photos.'}).status_code == 200
        transport.requests.clear()
        transport.routing['search_context'] = 'previous_user_message'
        turn = client.post(path + '/turns', json=payload('?', revision=1)).json()
        assert turn['reply'] == CHAT_REPLY_COPY['en']['journal_clarify'] and turn['sources'] == []
        assert transport.requests == [{'message': '?', 'history': [], 'locale': 'en'}]
