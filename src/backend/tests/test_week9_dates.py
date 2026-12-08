"""D10: one date contract across calendar, selected day and inclusive search."""
from datetime import datetime

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text

from app.routers import calendar
from test_account_data import HEADERS, application, register  # noqa: F401


@pytest.mark.parametrize('instant,expected_today', [
    ('2024-02-29T16:59:59+00:00', '2024-02-29'),
    ('2024-02-29T17:00:00+00:00', '2024-03-01'),
    ('2024-12-31T16:59:59+00:00', '2024-12-31'),
    ('2024-12-31T17:00:00+00:00', '2025-01-01'),
])
def test_midnight_never_moves_selected_journal_dates(application, instant, expected_today):
    application.dependency_overrides[calendar.utc_now] = lambda: datetime.fromisoformat(instant)
    with TestClient(application, headers=HEADERS) as client:
        register(client, 'dates')
        saved = {}
        for day in ('2024-02-28', '2024-02-29', '2024-03-01', '2024-12-31', '2025-01-01'):
            response = client.post('/api/entries', json={'content': 'Coffee: 100%_done', 'journal_date': day})
            assert response.status_code == 201
            saved[day] = response.json()['id']
        assert client.get('/api/stats/streak').json()['as_of'] == expected_today
        calendar_days = client.get('/api/calendar?year=2024&month=2').json()['days']
        assert len(calendar_days) == 29 and calendar_days[-1]['count'] == 1
        assert sum(day['count'] for day in calendar_days) == 2
        for day, identifier in saved.items():
            selected = client.get('/api/entries/by-date', params={'date': day}).json()
            search = client.get('/api/entries', params={
                'q': '100%_done', 'start': day, 'end': day, 'sort': 'oldest',
            }).json()
            assert [row['id'] for row in selected] == [row['id'] for row in search] == [identifier]
        results = client.get('/api/entries', params={
            'q': 'coffee', 'start': '2024-02-29', 'end': '2024-03-01', 'sort': 'oldest',
        }).json()
        assert [row['journal_date'] for row in results] == ['2024-02-29', '2024-03-01']
        assert client.get('/api/entries?start=2024-03-01&end=2024-02-29').status_code == 422
        assert client.get('/api/entries/by-date?date=2025-02-29').status_code == 422


def test_omitted_date_uses_bangkok_even_with_a_different_database_timezone(application):
    from app.config import DEVELOPMENT_USER_ID

    with application.state.engine.begin() as connection:
        connection.execute(text("SET LOCAL TIME ZONE 'Pacific/Honolulu'"))
        day = connection.scalar(text("""
            INSERT INTO journal_entries (id,user_id,content)
            VALUES (gen_random_uuid(),:owner,'Default date test') RETURNING journal_date
        """), {'owner': DEVELOPMENT_USER_ID})
        assert day == connection.scalar(text("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date"))
