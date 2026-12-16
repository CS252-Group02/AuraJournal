"""Run explicitly with WEEK10_PG_BIN pointing to local PostgreSQL tools."""
import os
from pathlib import Path
import secrets
import socket
import subprocess
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

from conftest import migrate
from scripts.verify_database_recovery import recovery_drill


@pytest.fixture
def recovery_databases(tmp_path):
    folder = os.environ.get("WEEK10_PG_BIN")
    if not folder:
        pytest.skip("Opt-in drill needs WEEK10_PG_BIN and an unprivileged OS user")
    tools = Path(folder)
    data = tmp_path / "cluster"
    password = secrets.token_hex(24)
    secret = tmp_path / "init-password"
    with secret.open("x") as output:
        secret.chmod(0o600)
        output.write(password + "\n")
    try:
        subprocess.run([tools / "initdb", "-D", data, "-U", "drill", "--auth=scram-sha-256",
                        "--no-locale", "--encoding=UTF8", "--pwfile", secret], check=True)
    finally:
        secret.unlink()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = URL.create("postgresql+psycopg", username="drill", password=password,
                     host="127.0.0.1", port=port, database="postgres")
    control = [tools / "pg_ctl", "-D", data, "-w"]
    subprocess.run([*control, "-l", tmp_path / "postgres.log", "-o",
                    f"-h 127.0.0.1 -p {port} -c unix_socket_directories=", "start"], check=True)
    try:
        admin = create_engine(url, isolation_level="AUTOCOMMIT")
        try:
            with admin.connect() as connection:
                connection.exec_driver_sql("CREATE DATABASE week10_source")
                connection.exec_driver_sql("CREATE DATABASE week10_restore")
        finally:
            admin.dispose()
        yield url.set(database="week10_source"), url.set(database="week10_restore"), tools
    finally:
        subprocess.run([*control, "-m", "fast", "stop"], check=True)


def test_real_metadata_recovery(recovery_databases, tmp_path):
    source, target, tools = recovery_databases
    engine = create_engine(source)
    alice, bob = uuid4(), uuid4()
    try:
        migrate(engine, "0012")
        with engine.begin() as connection:
            connection.execute(text("INSERT INTO users (id,email,password_hash) VALUES "
                                    "(:id,:email,'!disabled')"),
                               [{"id": alice, "email": "alice@example.test"},
                                {"id": bob, "email": "bob@example.test"}])
            connection.execute(text("INSERT INTO journal_entries (id,user_id,content,journal_date) "
                                    "VALUES (:id,:owner,'Legacy','2024-02-29')"),
                               {"id": uuid4(), "owner": alice})
        migrate(engine, "0013")
        with engine.begin() as connection:
            connection.execute(text("INSERT INTO journal_entries "
                                    "(id,user_id,content,journal_date,title,category) "
                                    "VALUES (:id,:owner,'Library','2026-12-01',:title,:category)"),
                               [{"id": uuid4(), "owner": alice, "title": "Sách mới", "category": "study"},
                                {"id": uuid4(), "owner": bob, "title": "Meeting", "category": "work"}])
    finally:
        engine.dispose()
    report = recovery_drill(source, target, tmp_path, pg_bin=tools)
    assert report["verified"] and report["revisions"] == ["0013"]
    assert report["table_rows"]["journal_entries"] == 3
    restored = create_engine(target)
    try:
        with restored.connect() as connection:
            rows = connection.execute(text(
                "SELECT user_id, content, journal_date::text, title, category FROM journal_entries"
            ))
            assert set(rows) == {
                (alice, "Legacy", "2024-02-29", None, None),
                (alice, "Library", "2026-12-01", "Sách mới", "study"),
                (bob, "Library", "2026-12-01", "Meeting", "work"),
            }
    finally:
        restored.dispose()
    with pytest.raises(ValueError, match="not empty"):
        recovery_drill(source, target, tmp_path, pg_bin=tools)
