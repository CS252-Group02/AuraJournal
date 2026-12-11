"""Operational signals must remain useful when provider exceptions contain private data."""
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException
from groq import APITimeoutError, AuthenticationError, RateLimitError, InternalServerError

from app.ai_errors import ai_service_error
from app.routers.transcription_upload import provider_error
from app.services import JournalTitleGenerator
from app.services._groq import JournalSummaryError
from test_ai_service import FakeCompletions, client_for


PRIVATE = "private-journal-secret-token"


@pytest.mark.parametrize(("kind", "reason", "status"), [
    (APITimeoutError, "timeout", 503),
    (AuthenticationError, "configuration", 503),
    (RateLimitError, "rate_limited", 503),
    (InternalServerError, "unavailable", 503),
    (None, "invalid_response", 502),
])
def test_groq_failure_logs_and_public_errors_omit_private_data(caplog, kind, reason, status):
    request = httpx.Request("POST", "https://api.groq.com", headers={"Authorization": PRIVATE})
    error = None
    if kind is APITimeoutError:
        error = kind(request=request)
    elif kind is not None:
        error = kind(PRIVATE, response=httpx.Response(429 if kind is RateLimitError else 503,
                     request=request), body={"secret": PRIVATE})
    completions = FakeCompletions(PRIVATE, error=error)
    with pytest.raises(JournalSummaryError) as caught:
        JournalTitleGenerator(client=client_for(completions)).generate(PRIVATE)
    public = ai_service_error(caught.value, invalid_detail="Invalid output.", unavailable_detail="Unavailable.")
    assert public.status_code == status
    assert f"reason={reason}" in caplog.text
    assert "elapsed_ms=" in caplog.text
    assert PRIVATE not in caplog.text
    assert PRIVATE not in public.detail
    assert len(completions.calls) == 1
    assert all(record.exc_info is None for record in caplog.records)


def test_missing_credentials_has_a_configuration_signal(monkeypatch, caplog):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(JournalSummaryError):
        JournalTitleGenerator().generate(PRIVATE)
    assert "reason=configuration" in caplog.text
    assert PRIVATE not in caplog.text


@pytest.mark.parametrize(("code", "status", "reason"), [
    ("timeout", 504, "timeout"), ("rate_limited", 429, "rate_limited"),
    ("not_configured", 503, "not_configured"), ("invalid_response", 502, "invalid_response"),
    (PRIVATE, 503, "unavailable"),
])
def test_upload_failure_signal_uses_only_known_codes(caplog, code, status, reason):
    with pytest.raises(HTTPException) as caught:
        provider_error({"code": code, "message": PRIVATE})
    assert caught.value.status_code == status
    assert f"reason={reason}" in caplog.text
    assert PRIVATE not in caplog.text
    assert PRIVATE not in caught.value.detail


def test_budget_signal_omits_identifiers_and_commits_before_rejection(caplog):
    from app.auth import utcnow
    from app.limits import consume
    from datetime import timedelta
    from unittest.mock import Mock

    session = Mock()
    session.execute.return_value.one.return_value = SimpleNamespace(
        attempts=11, expires_at=utcnow() + timedelta(seconds=50),
    )
    with pytest.raises(HTTPException) as caught:
        consume(session, [(f"ai:user:minute:{PRIVATE}", 10, 60)])
    session.commit.assert_called_once()
    assert caught.value.status_code == 429
    assert int(caught.value.headers["Retry-After"]) > 0
    assert "categories=ai" in caplog.text
    assert PRIVATE not in caplog.text
