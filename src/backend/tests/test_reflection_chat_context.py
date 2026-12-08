import json
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session

from app.models import ReflectionChat, ReflectionChatMessage
from app.routers.reflection_chat import CONTEXT_CHARS, bounded_history
from app.services.reflection_chat import ConversationTurn, GeneratedReflection, ReflectionChatAssistant
from test_account_data import HEADERS, register
from test_api import application_for
from test_reflection_chat import CONFIRMED, PATH, payload
from test_reflection_chat_journals import set_access, write_journal


GENERATED_REPLIES = {
    'out_of_scope': 'I can look up your journal entries rather than help with that request.',
    'unclear': 'A topic or date would help me find the entry.',
    'no_match': 'I could not find that in your entries.',
    'answer_only': 'Understood. I’ll answer without adding a follow-up.',
    'chat_recall': 'You asked about your journal earlier.',
}


class CapturingGroq:
    def __init__(self):
        self.requests = []
        self.histories = []
        self.schemas = []
        self.generation_fields = {}
        self.routing = {'outcome': 'reflection'}
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, messages, **kwargs):
        data = json.loads(messages[-1]['content'])
        self.requests.append(data)
        self.histories.append(messages[1:-1])
        self.schemas.append(kwargs['response_format'].get('json_schema', {}))
        if 'candidate_reply' in data:
            result = {'approved': True}
        elif 'mode' in data:
            result = {'reply': GENERATED_REPLIES[data['mode']], 'source_ids': [], **self.generation_fields}
        elif 'journal_excerpts' in data:
            result = {'reply': data['journal_excerpts'][0]['content'],
                      'source_ids': [source['id'] for source in data['journal_excerpts'][:1]], **self.generation_fields}
        else:
            result = self.routing
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(result)))])


def chat_path(client, *, confirmed=True):
    response = client.post(PATH, json=CONFIRMED if confirmed else {})
    assert response.status_code == 201
    return f'{PATH}/{response.json()["id"]}'


@pytest.mark.parametrize(('message', 'locale', 'title', 'journal_lookup', 'expected'), [
    ('Have I written about running?', 'en', 'Running in My Journals', True, 'Running in My Journals'),
    ('Mình đã viết gì gần đây?', 'vi', 'Nhật ký gần đây', False, 'Nhật ký gần đây'),
    ('Some private first message.', 'en', '**Invalid title**', False, 'New reflection'),
])
def test_first_reply_sets_title_once_with_no_extra_provider_call(migrated_engine, message, locale, title,
                                                                 journal_lookup, expected):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport, model='openai/gpt-oss-20b')
    transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup' if journal_lookup else 'unclear',
                         'reference': 'running' if journal_lookup else ''}
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        write_journal(client, 'I ran before breakfast.')
        path = chat_path(client)
        assert client.get(path).json()['chat']['title'] == 'New reflection'
        body = payload(message, locale=locale)
        transport.generation_fields = {'title': title}
        first = client.post(path + '/turns', json=body)
        assert first.status_code == 200, first.text
        assert client.post(path + '/turns', json=body).json() == first.json()
        assert len(transport.requests) == 3
        assert transport.schemas[1]['schema']['properties']['title'] == {'type': ['string', 'null']}
        assert 'title' not in transport.requests[2]['candidate_reply']
        assert client.get(PATH).json()['chats'][0]['title'] == expected
        transport.generation_fields = {'title': 'Replacement Title'}
        assert client.post(path + '/turns', json=payload(message, 1, locale)).status_code == 200
        assert 'title' not in transport.schemas[4]['schema']['properties']
        assert client.get(path).json()['chat']['title'] == expected


@pytest.mark.parametrize('title', [None, '', 'x' * 61, '# Heading', 'one\ntwo', 'https://example.test/', 42])
def test_invalid_title_is_optional_and_does_not_invalidate_the_reply(title):
    result = GeneratedReflection(reply='A valid answer.', source_ids=[], title=title)
    assert result.reply == 'A valid answer.' and result.title is None


def test_failed_first_reply_does_not_set_title_and_retry_can_set_it(migrated_engine):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    transport.routing = {'outcome': 'reflection', 'intent': 'unclear'}
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        path = chat_path(client)
        body = payload('A question about journal dates.')
        transport.generation_fields = {'title': 'Journal Dates', 'reply': 'An invalid question?'}
        assert client.post(path + '/turns', json=body).status_code == 502
        assert client.get(path).json()['chat']['title'] == 'New reflection'
        transport.generation_fields = {'title': 'Journal Dates'}
        assert client.post(path + '/turns', json=body).status_code == 200
        assert client.get(path).json()['chat']['title'] == 'Journal Dates'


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
        assert [json.loads(message['content'])['message'] for message in transport.histories[-3]] == [
            'Have I written about noodles?', running_query,
        ]
        assert transport.requests[-2]['journal_query'] == running_query
        assert transport.histories[-3] == transport.histories[-2] == transport.histories[-1]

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
        expected = [{'message': message, 'locale': 'en'}]
        source_free = {'message': message, 'locale': 'en', 'mode': 'out_of_scope'}
        assert transport.requests == expected + [
            source_free, {**source_free, 'candidate_reply': {'reply': turn['reply'], 'source_ids': []}},
        ]


@pytest.mark.parametrize('change', ['edit', 'delete'])
def test_follow_up_does_not_reuse_an_invalidated_citation(migrated_engine, change):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as client:
        register(client, 'alice')
        path = chat_path(client)
        entry = write_journal(client)
        transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup', 'reference': 'harbor'}
        assert client.post(path + '/turns', json=payload('Any entries about the harbor?')).json()['sources']
        if change == 'edit':
            assert client.patch(f'/api/entries/{entry}', json={'content': 'I walked by the harbor and took photos.'}).status_code == 200
        else:
            assert client.request('DELETE', f'/api/entries/{entry}', json={}).status_code == 204
        transport.requests.clear()
        transport.routing['search_context'] = 'previous_user_message'
        turn = client.post(path + '/turns', json=payload('?', revision=1)).json()
        assert turn['reply'] == GENERATED_REPLIES['unclear'] and turn['sources'] == []
        assert transport.requests[0] == {'message': '?', 'locale': 'en'}
        assert [message['role'] for message in transport.histories[-3]] == ['user']
        assert not transport.histories[-2]
        assert transport.requests[1] == {'message': '?', 'locale': 'en', 'mode': 'unclear'}


def test_context_survives_reopening_and_resolves_the_week_before(migrated_engine):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as client, TestClient(app, headers=HEADERS) as reopened:
        register(client, 'alice')
        reopened.cookies.update(client.cookies)
        recent_entry = write_journal(client, 'I cooked breakfast.', '2024-03-12')
        older_entry = write_journal(client, 'I bought a new book.', '2024-03-05')
        path = chat_path(client)
        transport.routing = {'outcome': 'reflection', 'intent': 'journal_lookup'}
        first = client.post(path + '/turns', json=payload('What did I write on 2024-03-12?'))
        assert first.json()['sources'][0]['entry_id'] == recent_entry
        assert reopened.get(path).json()['chat']['revision'] == 1

        transport.routing.update(search_context='previous_user_message', context_revision=1)
        next_turn = reopened.post(path + '/turns', json=payload('Còn tuần trước đó thì sao?', 1, 'vi'))
        assert next_turn.status_code == 200, next_turn.text
        assert [source['entry_id'] for source in next_turn.json()['sources']] == [older_entry]
        assert [json.loads(item['content'])['revision'] for item in transport.histories[-3]] == [1]

        transport.routing['context_revision'] = 99
        invalid = reopened.post(path + '/turns', json=payload('Tell me more about that', 2))
        assert invalid.json()['reply'] == GENERATED_REPLIES['unclear']
        assert not invalid.json()['sources']


def test_chat_recall_searches_older_same_chat_turns_and_keeps_roles(migrated_engine):
    app = application_for(migrated_engine)
    transport = CapturingGroq()
    app.state.reflection_chat_assistant = ReflectionChatAssistant(transport)
    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        register(alice, 'alice')
        register(bob, 'bob')
        own, other, foreign = chat_path(alice), chat_path(alice), chat_path(bob)
        with Session(migrated_engine) as db:
            for path, marker in [(own, 'my first question'), (other, 'other-chat marker'), (foreign, 'other-account marker')]:
                chat = db.get(ReflectionChat, UUID(path.rsplit('/', 1)[1]))
                chat.revision = 10
                for revision in range(1, 11):
                    key = {'chat_id': chat.id, 'revision': revision, 'turn_id': uuid4()}
                    message = f'Harbor bicycle: {marker}' if revision == 1 else f'Question number {revision}'
                    db.add(ReflectionChatMessage(**key, role='user', text=message))
                    db.add(ReflectionChatMessage(**key, role='assistant', text=f'Reply number {revision}', outcome='reflection'))
            db.commit()

        transport.routing = {'outcome': 'reflection', 'intent': 'chat_recall',
                             'reference': 'xe đạp', 'translated_reference': 'bicycle'}
        body = payload('Mình đã hỏi gì về xe đạp trong chat này?', 10, 'vi')
        response = alice.post(own + '/turns', json=body)
        assert response.status_code == 200, response.text
        assert response.json()['sources'] == []
        assert alice.post(own + '/turns', json=body).json() == response.json()
        assert bob.post(own + '/turns', json=body).status_code == 404
        routing, draft, review = transport.histories
        assert [json.loads(item['content'])['revision'] for item in routing if item['role'] == 'user'] == list(range(3, 11))
        assert draft == review
        assert draft[:2] == [
            {'role': 'user', 'content': json.dumps({'revision': 1, 'message': 'Harbor bicycle: my first question'})},
            {'role': 'assistant', 'content': 'Reply number 1'},
        ]
        assert 'other-chat marker' not in str(draft) and 'other-account marker' not in str(draft)


def test_history_budget_keeps_whole_turns_in_chronological_order():
    instant = datetime.now(timezone.utc)
    turns = [ConversationTurn(revision, 'x' * 2000, 'y' * 1200, instant, None)
             for revision in range(8, 0, -1)]
    kept = bounded_history(turns)
    assert [turn.revision for turn in kept] == [7, 8]
    assert sum(len(message['content']) for turn in kept for message in turn.provider_messages()) <= CONTEXT_CHARS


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
