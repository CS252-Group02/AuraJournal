from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.auth import current_user
from app.database import get_session
from app.models import User
from app.schemas.recap import AnnualRecapResponse
from app.services.recap_annual import build_annual_recap

router = APIRouter(prefix="/api/recap", tags=["recap"])


@router.get("/annual", response_model=AnnualRecapResponse)
def annual_recap(
    request: Request,
    year: int = Query(ge=1970, le=2100),
    tz_offset_minutes: int = Query(default=0, ge=-840, le=840),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    return build_annual_recap(
        session,
        user.id,
        year,
        request.app.state.image_storage,
        tz_offset_minutes=tz_offset_minutes,
    )
