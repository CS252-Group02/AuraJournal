from fastapi import APIRouter, Depends, Path, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.database import get_session
from app.models import MemoirTitle, User
from app.schemas.memoir import MemoirResponse, SaveMemoirTitleRequest, SaveMemoirTitleResponse
from app.services.memoir import build_memoir


router = APIRouter(prefix="/api/memoir", tags=["memoir"])


@router.get("/{year}", response_model=MemoirResponse)
def memoir_for_year(
    request: Request,
    year: int = Path(ge=1970, le=2100),
    tz_offset_minutes: int = Query(default=0, ge=-840, le=840),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    return build_memoir(session, user.id, year, tz_offset_minutes, image_storage=request.app.state.image_storage)


@router.post("/{year}/title", response_model=SaveMemoirTitleResponse)
def save_memoir_title(
    payload: SaveMemoirTitleRequest,
    year: int = Path(ge=1970, le=2100),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    title = session.scalar(select(MemoirTitle).where(
        MemoirTitle.user_id == user.id,
        MemoirTitle.year == year,
    ))
    if title is None:
        title = MemoirTitle(user_id=user.id, year=year, title=payload.title)
        session.add(title)
    else:
        title.title = payload.title
    session.commit()
    return {"title": title.title}


@router.delete("/{year}/title", status_code=204)
def delete_memoir_title(
    year: int = Path(ge=1970, le=2100),
    session: Session = Depends(get_session),
    user: User = Depends(current_user),
):
    title = session.scalar(select(MemoirTitle).where(
        MemoirTitle.user_id == user.id,
        MemoirTitle.year == year,
    ))
    if title is not None:
        session.delete(title)
        session.commit()
    return Response(status_code=204)
