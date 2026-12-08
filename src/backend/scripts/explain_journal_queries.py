"""D10: measure actual history queries with fictional multi-user data, then roll back."""
import argparse
from collections import Counter
from datetime import date, timedelta
import hashlib
import json
import math
import os
from statistics import median
from uuid import UUID, uuid4

from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.database import make_engine
from app.services.journal_history import daily_entry_counts, entries_in_range, search_entries


def benchmark(engine, rows=20000, users=10, repeats=5):
    if users < 2 or rows < users or repeats < 1:
        raise ValueError('Use at least two users, one row per user and one measurement.')
    owners = [uuid4() for _ in range(users)]
    plans, timings, verified_counts = {}, {}, {}
    epoch, day = date(2024, 1, 1), date(2024, 2, 29)
    start, end = date(2024, 2, 1), date(2024, 2, 29)
    with engine.connect() as connection, connection.begin() as transaction:
        for index, owner in enumerate(owners):
            amount = rows // users + int(index < rows % users)
            connection.execute(text("INSERT INTO users (id,email,password_hash) VALUES (:owner,:email,'!disabled')"),
                               {'owner': owner, 'email': f'benchmark-{owner}@example.test'})
            connection.execute(text("""
                INSERT INTO journal_entries (id,user_id,content,journal_date)
                SELECT md5(CAST(:owner AS text) || '/' || i)::uuid, :owner,
                       CASE WHEN i % 9 = 0 THEN 'Coffee by the river. ' ELSE 'Notes about school. ' END ||
                       CASE WHEN i % 29 = 0 THEN '100%_done ' ELSE '' END ||
                       repeat('This is a fictional journal for query measurement. ', 12),
                       DATE '2024-01-01' + (i % 731)
                FROM generate_series(1,:rows) AS i
            """), {'owner': owner, 'rows': amount})
        connection.execute(text('ANALYZE journal_entries'))
        # Independent expected results also check deterministic UUID ties.
        count = rows // users + int(rows % users > 0)
        expected = [(epoch + timedelta(days=i % 731),
                     UUID(hashlib.md5(f'{owners[0]}/{i}'.encode()).hexdigest()), i)
                    for i in range(1, count + 1)]
        ordered = sorted(expected, reverse=True)
        cases = {
            'day_lookup': (lambda s: entries_in_range(s, owners[0], day, day),
                           [identifier for d, identifier, _ in ordered if d == day]),
            'month_counts': (lambda s: daily_entry_counts(s, owners[0], start, end),
                             dict(Counter(d for d, _, _ in expected if start <= d <= end))),
            'keyword_range': (lambda s: search_entries(s, owners[0], 'coffee', start, end, limit=50),
                              [identifier for d, identifier, i in ordered if start <= d <= end and i % 9 == 0][:50]),
            'keyword_history': (lambda s: search_entries(s, owners[0], 'coffee', limit=50),
                                [identifier for _, identifier, i in ordered if i % 9 == 0][:50]),
            'keyword_literal': (lambda s: search_entries(s, owners[0], '100%_done', limit=50),
                                [identifier for _, identifier, i in ordered if i % 29 == 0][:50]),
            'keyword_miss': (lambda s: search_entries(s, owners[0], 'zz_no_match'), []),
        }
        with Session(bind=connection, join_transaction_mode='create_savepoint') as session:
            for name, (query, expected_result) in cases.items():
                captured = []

                def capture(conn, cursor, statement, parameters, context, executemany):
                    if statement.lstrip().upper().startswith('SELECT'):
                        captured.append((statement, parameters))

                event.listen(connection, 'before_cursor_execute', capture)
                try:
                    result = query(session)
                finally:
                    event.remove(connection, 'before_cursor_execute', capture)
                actual = result if isinstance(result, dict) else [entry.id for entry in result]
                if actual != expected_result:
                    raise AssertionError(f'{name}: owner/date/content results differ from the fixture.')
                if len(captured) != 1:
                    raise AssertionError(f'{name}: expected one query, got {len(captured)}.')
                statement, parameters = captured[0]
                samples = []
                for _ in range(repeats):
                    plan = connection.exec_driver_sql('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + statement,
                                                      parameters).scalar_one()
                    samples.append(plan[0]['Execution Time'])
                plans[name] = plan
                timings[name] = {'median_ms': median(samples),
                                 'p95_ms': sorted(samples)[math.ceil(0.95 * repeats) - 1],
                                 'samples': repeats}
                verified_counts[name] = sum(actual.values()) if isinstance(actual, dict) else len(actual)
        transaction.rollback()
    return {'synthetic_rows': rows, 'users': users, 'date_span_days': 731,
            'verified_counts': verified_counts, 'timings': timings, 'plans': plans,
            'scope': 'Local PostgreSQL execution after warm-up; excludes HTTP, network and concurrent load.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--rows', type=int, default=20000)
    parser.add_argument('--users', type=int, default=10)
    parser.add_argument('--repeats', type=int, default=5)
    args = parser.parse_args()
    url = os.environ.get('TEST_DATABASE_URL')
    if not url:
        raise SystemExit('Set TEST_DATABASE_URL to a disposable database migrated to head.')
    engine = make_engine(url)
    try:
        print(json.dumps(benchmark(engine, args.rows, args.users, args.repeats), indent=2))
    finally:
        engine.dispose()


if __name__ == '__main__':
    main()
