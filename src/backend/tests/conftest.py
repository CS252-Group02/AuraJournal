import os
from pathlib import Path
from uuid import uuid4

from alembic import command
from alembic.config import Config
import pytest
import httpx
from websockets.asyncio.client import connect as websocket_connect
from sqlalchemy import create_engine, text

from app.database import make_engine


@pytest.fixture(autouse=True)
def disable_pixel_art_workers(monkeypatch):
    # API tests share their connection pool with lifespan workers. Run worker
    # passes explicitly; lifecycle tests can opt in before starting the app.
    monkeypatch.setenv("PIXEL_ART_WORKER_ENABLED", "false")


@pytest.fixture(autouse=True)
def block_external_http(monkeypatch):
    """Provider calls must be fakes; ASGI/MockTransport and PostgreSQL still work."""
    def blocked(*args, **kwargs):
        # pytest's failure derives from BaseException, so SDK retry/error handlers
        # cannot swallow it and accidentally make a provider-error test pass.
        pytest.fail("Real HTTP is forbidden in automated tests. Inject a fake provider or MockTransport.")

    async def blocked_async(*args, **kwargs):
        blocked()

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", blocked)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", blocked_async)
    # Patch the class method so even previously imported connect aliases cannot
    # establish real provider sockets or make billable calls in automated tests.
    monkeypatch.setattr(websocket_connect, "create_connection", blocked_async)


def _database_url():
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.fail("TEST_DATABASE_URL must point to a disposable PostgreSQL test database.")
    return url


@pytest.fixture
def database_url():
    return _database_url()


def migrate(engine, revision="head", downgrade=False, stamp=False):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        if stamp:
            command.stamp(config, revision)
        elif downgrade:
            command.downgrade(config, revision)
        else:
            command.upgrade(config, revision)


def _reset_schema(engine, tables):
    quoted_tables = ", ".join(f'"{table}"' for table in tables)
    with engine.begin() as connection:
        if quoted_tables:
            connection.execute(text(f"TRUNCATE TABLE {quoted_tables} RESTART IDENTITY CASCADE"))
        connection.execute(text(
            "INSERT INTO users (id, email, password_hash) "
            "VALUES ('00000000-0000-4000-8000-000000000001', 'development@aurajournal.local', '!disabled') "
            "ON CONFLICT (id) DO NOTHING"
        ))


@pytest.fixture
def isolated_engine(database_url):
    admin = make_engine(database_url)
    schema = "test_" + uuid4().hex
    with admin.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    engine = create_engine(
        database_url, connect_args={"options": f"-csearch_path={schema}"}, pool_pre_ping=True
    )
    try:
        yield engine
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


@pytest.fixture(scope="session")
def _shared_migrated_schema():
    url = _database_url()
    admin = make_engine(url)
    schema = "test_session_" + uuid4().hex
    with admin.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    engine = create_engine(
        url, connect_args={"options": f"-csearch_path={schema}"}, pool_pre_ping=True
    )
    try:
        migrate(engine)
        with engine.connect() as connection:
            tables = list(connection.scalars(text(
                "SELECT tablename FROM pg_tables "
                "WHERE schemaname = :schema AND tablename <> 'alembic_version' "
                "ORDER BY tablename"
            ), {"schema": schema}))
        yield engine, tables
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


@pytest.fixture
def migrated_engine(_shared_migrated_schema):
    engine, tables = _shared_migrated_schema
    try:
        yield engine
    finally:
        _reset_schema(engine, tables)
