"""D07: one two-browser journey across journals, AI sources and private media."""
from unittest.mock import Mock

from fastapi.testclient import TestClient

from test_account_data import HEADERS, DAY, application, register, seed_account_data  # noqa: F401
from test_reflection_chat import PATH, payload
from test_reflection_chat_journals import JournalAssistant, set_access


def test_two_accounts_cannot_cross_journal_ai_and_media_boundaries(application):
    app = application
    app.state.reflection_chat_assistant = JournalAssistant()
    app.state.journal_summarizer = Mock()
    with TestClient(app, headers=HEADERS) as alice, TestClient(app, headers=HEADERS) as bob:
        alice_id, _ = register(alice, 'alice')
        bob_id, _ = register(bob, 'bob')
        a_entry, _, a_key = seed_account_data(app, alice, alice_id)
        b_entry, _, b_key = seed_account_data(app, bob, bob_id)
        for client, own, foreign, foreign_user in (
            (alice, a_entry, b_entry, bob_id), (bob, b_entry, a_entry, alice_id),
        ):
            # An injected identity must never replace the session's owner.
            params = {'user_id': str(foreign_user), 'q': 'private walk',
                      'start': str(DAY), 'end': str(DAY)}
            entries = client.get('/api/entries', params=params)
            assert [row['id'] for row in entries.json()] == [str(own)]
            assert [row['id'] for row in client.get('/api/entries/by-date', params={
                'date': str(DAY), 'user_id': str(foreign_user),
            }).json()] == [str(own)]
            calendar = client.get('/api/calendar?year=2024&month=2').json()
            assert sum(day['count'] for day in calendar['days']) == 1
            assert len(client.get('/api/entries/export').json()) == 1
            feed = client.get('/api/entries/pixel-art/memories', params={'as_of': str(DAY)}).json()
            assert [entry['entry_id'] for day in feed['days'] for entry in day['entries']] == [str(own)]
            recent = client.get('/api/entries/pixel-art/recent', params={'as_of': str(DAY)}).json()
            content_url = recent[0]['image']['content_url']
            assert str(own) in content_url
            media = client.get(content_url)
            assert media.status_code == 200 and media.headers['cache-control'] == 'no-store'
            for method, suffix, body in (
                ('GET', '', None), ('PATCH', '', {'content': 'Intrusion'}), ('DELETE', '', {}),
                ('POST', '/summary', {}), ('POST', '/pixel-art', {}),
                ('POST', '/pixel-art/retry', {}), ('GET', '/pixel-art', None),
                ('GET', '/pixel-art/status', None), ('GET', '/pixel-art/content', None),
            ):
                response = client.request(method, f'/api/entries/{foreign}{suffix}',
                                          **({'json': body} if body is not None else {}))
                assert response.status_code == 404, (method, suffix, response.text)
            assert client.get(f'/api/entries/{own}').json()['content'] == 'A private walk'

            # Inspect the exact source records passed to each AI boundary.
            weekly = Mock()
            weekly.generate.return_value = {'summary': 'A private walk',
                'questions': ['What did you notice?', 'What would you revisit?'], 'source_dates': [str(DAY)]}
            app.state.weekly_reflection_generator = weekly
            assert client.post('/api/weekly-reflections', json={'period_start': str(DAY)}).status_code == 200
            assert [row['id'] for row in weekly.generate.call_args.args[0]] == [str(own)]
            answerer = Mock()
            answerer.answer.return_value = {'status': 'answered', 'answer': 'You took a private walk.',
                                            'source_dates': [str(DAY)]}
            app.state.journal_question_answerer = answerer
            assert client.post('/api/entries/ask', json={'question': 'Where did I walk?'}).status_code == 200
            assert [row['id'] for row in answerer.answer.call_args.args[1]] == [str(own)]
            chat = f'{PATH}/{client.post(PATH, json={}).json()["id"]}'
            assert set_access(client, chat, True, 0).status_code == 200
            # The shared fake routes using the first word as the journal reference.
            reply = client.post(chat + '/turns', json=payload('Walk. Help me reflect on it.'))
            assert reply.status_code == 200
            assert reply.json()['sources'] == [{'entry_id': str(own), 'journal_date': str(DAY)}]
            intruder = bob if client is alice else alice
            assert intruder.get(chat).status_code == 404
            assert intruder.post(chat + '/turns', json=payload()).status_code == 404
            assert intruder.request('DELETE', chat, json={}).status_code == 404

        assert app.state.image_storage.path(a_key).exists()
        assert app.state.image_storage.path(b_key).exists()
        app.state.journal_summarizer.summarize.assert_not_called()
        with TestClient(app, headers=HEADERS) as anonymous:
            for path in (f'/api/entries/{a_entry}', f'/api/entries/{a_entry}/pixel-art/content',
                         '/api/weekly-reflections/' + str(DAY), PATH):
                assert anonymous.get(path).status_code == 401
