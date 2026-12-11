from collections.abc import Sequence
import logging
from time import monotonic
from typing import Literal, Protocol, TypedDict, TypeVar

from groq import (
    APIConnectionError,
    APIResponseValidationError,
    APIStatusError,
    APITimeoutError,
    AuthenticationError,
    Groq,
    PermissionDeniedError,
    RateLimitError,
)
from pydantic import BaseModel, ValidationError

from app.config import groq_api_key, groq_model
from app.schemas.ai import JournalTitleRequest


ResponseModel = TypeVar("ResponseModel", bound=BaseModel)
logger = logging.getLogger(__name__)


class ChatHistoryMessage(TypedDict):
    role: Literal['user', 'assistant']
    content: str


class JournalSummaryError(RuntimeError):
    """Base error for journal summary failures."""


class EmptyJournalError(JournalSummaryError):
    """Raised when there is no journal text to summarize."""


class AIServiceNotConfiguredError(JournalSummaryError):
    """Raised when the AI service has no usable credentials."""


class AIServiceUnavailableError(JournalSummaryError):
    """Raised when the AI provider cannot complete a request."""


class AIRateLimitError(AIServiceUnavailableError):
    def __init__(self, retry_after: int):
        super().__init__('AI service is rate limited.')
        self.retry_after = retry_after


class AIInvalidResponseError(JournalSummaryError):
    """Raised when the AI provider returns an unusable response."""


class GroqChatClient(Protocol):
    @property
    def chat(self): ...


def validate_journal_text(text: str) -> str:
    """Reuse the existing single-journal budget, including for direct callers.

    Keep the established empty-input exception; other input contract violations
    are Pydantic validation errors. Never apply this limit to serialized weeks.
    """
    if not isinstance(text, str) or not text.strip():
        raise EmptyJournalError("Journal text cannot be empty.")
    JournalTitleRequest(content=text)
    return text


class _GroqJSONClient:
    """Internal Groq transport shared by journal AI services."""

    def __init__(
        self,
        client: GroqChatClient | None = None,
        model: str | None = None,
    ) -> None:
        self._client = client
        self._api_key = groq_api_key() if client is None else None
        self._model = model or groq_model()

    def generate(
        self, text: str, *, system_prompt: str, response_model: type[ResponseModel],
        max_completion_tokens: int = 300, json_schema: dict | None = None, timeout: float | None = None,
        history: Sequence[ChatHistoryMessage] = (),
    ) -> ResponseModel:
        started = monotonic()
        try:
            return self._generate(text, system_prompt=system_prompt, response_model=response_model,
                                  max_completion_tokens=max_completion_tokens, json_schema=json_schema,
                                  timeout=timeout, history=history)
        except (AIServiceNotConfiguredError, AIServiceUnavailableError, AIInvalidResponseError) as error:
            reason = "unavailable"
            if isinstance(error, AIServiceNotConfiguredError):
                reason = "configuration"
            elif isinstance(error, AIRateLimitError):
                reason = "rate_limited"
            elif isinstance(error, AIInvalidResponseError):
                reason = "invalid_response"
            elif isinstance(error.__cause__, APITimeoutError):
                reason = "timeout"
            status = getattr(error.__cause__, "status_code", None)
            logger.warning("AI provider failure provider=groq operation=%s reason=%s status=%s elapsed_ms=%d",
                           response_model.__name__, reason, status if isinstance(status, int) else None,
                           (monotonic() - started) * 1000)
            raise

    def _generate(
        self, text: str, *, system_prompt: str, response_model: type[ResponseModel],
        max_completion_tokens: int = 300, json_schema: dict | None = None, timeout: float | None = None,
        history: Sequence[ChatHistoryMessage] = (),
    ) -> ResponseModel:
        if not isinstance(text, str) or not (journal_text := text.strip()):
            raise EmptyJournalError("Journal text cannot be empty.")

        client = self._configured_client()
        response_format = ({"type": "json_schema", "json_schema": json_schema}
                           if json_schema is not None else {"type": "json_object"})
        options = {"timeout": timeout} if timeout is not None else {}
        try:
            completion = client.chat.completions.create(
                model=self._model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    *history,
                    {"role": "user", "content": journal_text},
                ],
                response_format=response_format,
                temperature=0,
                max_completion_tokens=max_completion_tokens,
                **options,
            )
        except (AuthenticationError, PermissionDeniedError) as error:
            raise AIServiceNotConfiguredError(
                "AI service credentials are invalid."
            ) from error
        except APIResponseValidationError as error:
            raise AIInvalidResponseError(
                "AI service returned an invalid response."
            ) from error
        except RateLimitError as error:
            retry = error.response.headers.get('Retry-After', '')
            seconds = max(1, int(retry)) if retry.isascii() and retry.isdecimal() and len(retry) <= 6 else 30
            raise AIRateLimitError(seconds) from error
        except (APIConnectionError, APIStatusError) as error:
            raise AIServiceUnavailableError(
                "AI service is unavailable."
            ) from error

        try:
            content = completion.choices[0].message.content
            if not isinstance(content, str) or not content.strip():
                raise ValueError("Empty AI response")
            return response_model.model_validate_json(content)
        except (AttributeError, IndexError, TypeError, ValueError, ValidationError) as error:
            raise AIInvalidResponseError(
                "AI service returned an invalid response."
            ) from error

    def _configured_client(self) -> GroqChatClient:
        if self._client is not None:
            return self._client
        if not self._api_key or not self._api_key.strip():
            raise AIServiceNotConfiguredError(
                "GROQ_API_KEY is not configured."
            )
        self._client = Groq(api_key=self._api_key, timeout=20.0, max_retries=0)
        return self._client
