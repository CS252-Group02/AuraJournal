from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import ValidationError

from app.ai_errors import ai_service_error
from app.limits import ai_budget
from app.schemas.ai import JournalMetadataRequest, JournalTitleRequest, JournalTitleResponse
from app.services.ai_metadata import JournalMetadata, JournalMetadataGenerator
from app.services import (
    AIInvalidResponseError,
    AIServiceNotConfiguredError,
    AIServiceUnavailableError,
    EmptyJournalError,
    JournalTitleGenerator,
    JournalTitle,
)

router = APIRouter(
    prefix="/api/ai", tags=["AI journal metadata"], dependencies=[Depends(ai_budget)]
)


def get_journal_title_generator(request: Request) -> JournalTitleGenerator:
    return request.app.state.journal_title_generator


def get_journal_metadata_generator(request: Request) -> JournalMetadataGenerator:
    return request.app.state.journal_metadata_generator


@router.post("/suggest-metadata", response_model=JournalMetadata)
def suggest_metadata(payload: JournalMetadataRequest,
                     generator: JournalMetadataGenerator = Depends(get_journal_metadata_generator)):
    try:
        if generator is None:
            raise AIServiceNotConfiguredError
        result = JournalMetadata.model_validate(generator.generate(payload.content, include_title=payload.include_title))
        if payload.include_title and result.suggested_title is None:
            raise AIInvalidResponseError
        if not payload.include_title:
            result.suggested_title = None
        return result
    except EmptyJournalError:
        raise HTTPException(422, "Journal content cannot be empty.") from None
    except (AIInvalidResponseError, ValidationError, AIServiceNotConfiguredError, AIServiceUnavailableError) as error:
        raise ai_service_error(error, invalid_detail="AI service returned invalid journal metadata.",
                               unavailable_detail="AI metadata service is unavailable. Please try again later.") from None


@router.post("/suggest-title", response_model=JournalTitleResponse)
def suggest_title(
    payload: JournalTitleRequest,
    generator: JournalTitleGenerator = Depends(get_journal_title_generator),
) -> JournalTitleResponse:
    try:
        if generator is None:
            raise AIServiceNotConfiguredError
        result = JournalTitle.model_validate(generator.generate(payload.content))
    except EmptyJournalError:
        raise HTTPException(
            status_code=422, detail="Journal content cannot be empty."
        ) from None
    except (AIInvalidResponseError, ValidationError, AIServiceNotConfiguredError, AIServiceUnavailableError) as error:
        raise ai_service_error(error,
            invalid_detail="AI service returned an invalid response.",
            unavailable_detail="AI title service is unavailable. Please try again later.",
        ) from None

    return JournalTitleResponse(suggested_title=result.suggested_title)
