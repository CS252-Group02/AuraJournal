import json
from datetime import datetime, timezone
from types import SimpleNamespace

from fastapi.testclient import TestClient
import pytest

from app.services.reflection_chat import ReflectionChatAssistant
from test_account_data import HEADERS, register
from test_api import application_for
from test_reflection_chat import CONFIRMED, PATH, payload
from test_reflection_chat_journals import set_access, write_journal


GENERATED_REPLIES = {
    'out_of_scope': 'I can look up your journal entries rather than help with that request.',
    'unclear': 'A topic or date would help me find the entry.',
    'no_match': 'I could not find that in your entries.',
    'answer_only': 'Understood. I’ll answer without adding a follow-up.',
}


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
        elif 'mode' in data:
            result = {'reply': GENERATED_REPLIES[data['mode']], 'source_ids': []}
        elif 'journal_excerpts' in data:
            result = {'reply': data['journal_excerpts'][0]['content'],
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
        assert empty['reply'] == GENERATED_REPLIES['no_match'] and empty['sources'] == []
        assert len(transport.requests) == sent + 3
        assert transport.requests[-2] == {'message': 'Any entry about cycling?', 'locale': 'en', 'mode': 'no_match'}
        assert send(path, 'What did I do last week?', 4)['sources'][0]['entry_id'] == running
        assert {source['id'] for source in transport.requests[-2]['journal_excerpts']} == {noodles, running}
        assert send(path, 'Tuần trước mình làm gì?', 5, zone='UTC', locale='vi')['sources'][0]['entry_id'] == prior_sunday
        assert bob.get(path).status_code == 404


@pytest.mark.parametrize('message', [
    'How do I solve a recursive factorial coding problem in Python?',
    'Tell me the history of chess.',
    'Did I say noodles?',
])
def test_non_journal_requests_get_a_generated_decline_without_retrieval(migrated_engine, monkeypatch, message):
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
            'out_of_scope', GENERATED_REPLIES['out_of_scope'], [],
        )
        expected = [] if message == 'Did I say noodles?' else [{'message': message, 'history': [], 'locale': 'en'}]
        source_free = {'message': message, 'locale': 'en', 'mode': 'out_of_scope'}
        assert transport.requests == expected + [
            source_free, {**source_free, 'candidate_reply': {'reply': turn['reply'], 'source_ids': []}},
        ]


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
        assert turn['reply'] == GENERATED_REPLIES['unclear'] and turn['sources'] == []
        assert transport.requests[0] == {'message': '?', 'history': [], 'locale': 'en'}
        assert transport.requests[1] == {'message': '?', 'locale': 'en', 'mode': 'unclear'}


def test_brief_questions_and_random_memories_answer_directly(migrated_engine):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        register(alice, 'alice')
        register(bob, 'bob')
        running = 'I ran two kilometers and walked the last hill.'
        alice_entry = write_journal(alice, running)
        write_journal(bob, 'I went dancing with friends.')
        alice_chat = chat_path(alice)

        transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup', 'reference': 'run'}
        reply = alice.post(alice_chat + '/turns', json=payload('have i run')).json()
        assert reply['reply'] == running
        assert [source['entry_id'] for source in reply['sources']] == [alice_entry]

        transport.routing = {'outcome': 'reflection', 'intent': 'random_journal'}
        message = payload('give me a random journal event i had', revision=1)
        reply = alice.post(alice_chat + '/turns', json=message).json()
        assert reply['reply'] == running
        assert [source['entry_id'] for source in reply['sources']] == [alice_entry]
        assert len(transport.requests[-2]['journal_excerpts']) == 1

        before = len(transport.requests)
        assert alice.post(alice_chat + '/turns', json=message).json() == reply
        style = alice.post(alice_chat + '/turns', json=payload('dont ask me back', revision=2)).json()
        assert style['reply'] == GENERATED_REPLIES['answer_only'] and not style['sources']
        assert len(transport.requests) == before + 2
        assert transport.requests[-2] == {'message': 'dont ask me back', 'locale': 'en', 'mode': 'answer_only'}


def test_cross_language_topics_match_either_complete_form_within_owner_and_dates(migrated_engine):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        register(alice, 'alice')
        register(bob, 'bob')
        running = write_journal(alice, 'I ran two kilometers.', '2024-03-03')
        write_journal(alice, 'Mình ăn chay, nhưng bánh bị cháy.', '2024-03-04')
        cycling = write_journal(alice, 'Buổi sáng mình đạp xe dọc bờ sông.', '2024-03-03')
        write_journal(alice, 'I went cycling in the evening.', '2024-03-03')
        write_journal(alice, 'I went morning cycling and đạp xe buổi sáng yesterday.', '2024-03-02')
        gardening = write_journal(alice, 'I spent the afternoon gardening.', '2024-03-03')
        write_journal(bob, 'I went morning cycling and grew orchids in the garden.', '2024-03-03')
        path = chat_path(alice)

        for revision, (message, locale, topic, translated, expected) in enumerate([
            ('Have I run?', 'en', 'run', 'x' * 121, running),
            ('tao có chạy ko', 'vi', 'chạy', 'run', running),
            ('Did I journal about morning cycling on 2024-03-03?', 'en', 'morning cycling', 'đạp xe buổi sáng', cycling),
            ('Mình có làm vườn không?', 'vi', 'làm vườn', 'gardening', gardening),
        ]):
            transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup', 'reference': topic,
                                 'translated_reference': translated}
            response = alice.post(path + '/turns', json=payload(message, revision, locale))
            assert response.status_code == 200, response.text
            assert [source['entry_id'] for source in response.json()['sources']] == [expected]
            generation = transport.requests[-2]
            assert generation['locale'] == locale
            assert [source['id'] for source in generation['journal_excerpts']] == [expected]
            assert 'translated_reference' not in generation

        transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup', 'reference': 'orchids',
                             'translated_reference': 'đạp xe'}
        response = alice.post(path + '/turns', json=payload('Have I written about lavender?', 4))
        assert response.status_code == 200, response.text
        assert response.json()['sources'] == []
        assert transport.requests[-2]['mode'] == 'no_match'
