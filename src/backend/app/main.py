from contextlib import asynccontextmanager
import base64
import hashlib
import re
from threading import BoundedSemaphore
import asyncio
import os

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from app.config import database_url as configured_database_url, frontend_origin
from app.database import make_engine
from app.routers.entries import router as entries_router
from app.routers.journal_qa import router as journal_qa_router
from app.services.journal_qa import GroqJournalQuestionAnswerer
from app.routers.auth import router as auth_router
from app.routers.summaries import router as summaries_router
from app.routers.titles import router as titles_router
from app.routers.reflections import router as reflections_router
from app.routers.reflection_chat import router as reflection_chat_router
from app.routers.weekly_reflections import router as weekly_reflections_router
from app.services.weekly_recap import WeeklyRecapGenerator
from app.services.weekly_reflection import GroqWeeklyReflectionGenerator
from app.services.recap_persona import RecapPersonaGenerator
from app.services.memoir_chapter_titles import MemoirChapterTitleGenerator
from app.services.memoir_book_titles import MemoirBookTitleGenerator
from app.services.reflection_chat import ReflectionChatAssistant
from app.services import JournalSummarizer, JournalTitleGenerator
from app.services.ai_metadata import JournalMetadataGenerator
from app.services.ai_mood import JournalMoodAnalyzer
from app.auth import require_browser_request
from app.deployment import production, validate_settings, validate_database
from app.request_limits import RequestSizeLimit
from app.config import (
    frontend_dist_dir,
    journal_image_storage_backend,
    journal_image_storage_dir,
    pixellab_enabled,
    pixel_worker_concurrency,
    pixel_worker_enabled,
    preserve_existing_images_on_edit,
)
from app.routers.pixel_art import router as pixel_art_router
from app.services.image_storage import DatabaseImageStorage, ImageStorage
from app.services.pixel_art import MomentExtractor
from app.services.pixellab import PixelLabClient
from app.services.pixel_jobs import PixelArtWorkers
from app.routers.transcriptions import router as transcriptions_router
from app.routers.transcription_upload import router as transcription_upload_router
from app.routers.memoir import router as memoir_router
from app.services import DeepgramStreamingClient
from app.services.deepgram_recorded import DeepgramRecordedClient


def create_app(database_url: str | None = None) -> FastAPI:
    url = database_url or configured_database_url()
    validate_settings(url, frontend_origin())
    engine = make_engine(url)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        workers = None
        try:
            if production():
                validate_database(engine)
            if pixel_worker_enabled():
                workers = PixelArtWorkers(app.state)
                workers.start()
            yield
        finally:
            if workers is not None:
                await asyncio.to_thread(workers.stop)
            engine.dispose()

    app = FastAPI(title="AuraJournal API", lifespan=lifespan, dependencies=[Depends(require_browser_request)])
    app.state.engine = engine
    app.state.session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    app.state.journal_summarizer = JournalSummarizer()
    app.state.journal_title_generator = JournalTitleGenerator()
    app.state.journal_metadata_generator = JournalMetadataGenerator()
    app.state.journal_mood_analyzer = JournalMoodAnalyzer()
    app.state.weekly_recap_generator = WeeklyRecapGenerator()
    app.state.weekly_reflection_generator = GroqWeeklyReflectionGenerator()
    app.state.recap_persona_generator = RecapPersonaGenerator()
    app.state.memoir_chapter_title_generator = MemoirChapterTitleGenerator()
    app.state.memoir_book_title_generator = MemoirBookTitleGenerator()
    app.state.journal_question_answerer = GroqJournalQuestionAnswerer()
    app.state.reflection_chat_assistant = ReflectionChatAssistant()
    app.state.deepgram_streaming_client = DeepgramStreamingClient(open_timeout=8)
    app.state.deepgram_recording_client = DeepgramRecordedClient()
    app.state.moment_extractor = MomentExtractor()
    app.state.pixellab_client = PixelLabClient()
    if journal_image_storage_backend() == "database":
        app.state.image_storage = DatabaseImageStorage(app.state.session_factory)
    else:
        app.state.image_storage = ImageStorage(journal_image_storage_dir())
    app.state.pixel_art_enabled = pixellab_enabled()
    app.state.pixel_worker_enabled = pixel_worker_enabled()
    app.state.preserve_existing_images_on_edit = preserve_existing_images_on_edit()
    app.state.pixel_art_concurrency = pixel_worker_concurrency()
    app.state.pixel_art_capacity = BoundedSemaphore(app.state.pixel_art_concurrency)

    @app.get("/api/health", include_in_schema=False)
    def health(request: Request):
        with request.app.state.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {"status": "ok"}

    @app.middleware("http")
    async def private_responses(request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/assets/") and response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        if production():
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response
    app.add_middleware(RequestSizeLimit)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[frontend_origin()],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-AuraJournal-CSRF"],
        expose_headers=["Retry-After"],
    )

    @app.exception_handler(SQLAlchemyError)
    async def database_error_handler(_, __):
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Database is unavailable. Please try again later."},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_, error):
        # Pydantic's default details include submitted input, including passwords.
        return JSONResponse(status_code=422, content={"detail": [
            {"loc": list(item["loc"]), "msg": item["msg"], "type": item["type"]}
            for item in error.errors()
        ]})

    from app.routers.calendar import router as calendar_router
    from app.routers.mood import router as mood_router
    from app.routers.recap import router as recap_router
    app.include_router(calendar_router)
    app.include_router(mood_router)
    app.include_router(recap_router)
    app.include_router(memoir_router)
    app.include_router(journal_qa_router)
    from app.routers.journal_photos import router as journal_photos_router
    app.include_router(entries_router)
    app.include_router(journal_photos_router)
    app.include_router(summaries_router)
    app.include_router(titles_router)
    app.include_router(auth_router)
    app.include_router(reflections_router)
    if os.getenv('REFLECTION_CHAT_ENABLED', 'true').strip().lower() != 'false':
        app.include_router(reflection_chat_router)
    app.include_router(weekly_reflections_router)
    app.include_router(pixel_art_router)
    app.include_router(transcriptions_router)
    app.include_router(transcription_upload_router)

    dist_dir = frontend_dist_dir()
    if dist_dir is not None and (dist_dir / "index.html").is_file():
        index_path = dist_dir / "index.html"
        html = index_path.read_text(encoding="utf-8").replace("\r\n", "\n").replace("\r", "\n")
        scripts = re.findall(r"<script>([\s\S]*?)</script>", html)
        script_src = "'self'"
        if len(scripts) == 1:
            digest = base64.b64encode(hashlib.sha256(scripts[0].encode("utf-8")).digest()).decode("ascii")
            script_src = f"'self' 'sha256-{digest}'"
        csp = (
            f"default-src 'self'; script-src {script_src}; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "img-src 'self' blob: data:; media-src 'self' blob:; "
            "font-src 'self' https://fonts.gstatic.com; "
            "connect-src 'self' wss: https:; frame-ancestors 'none'; "
            "base-uri 'self'; form-action 'self'"
        )

        @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
        def serve_frontend(full_path: str):
            if full_path == "api" or full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Not Found")
            if full_path:
                candidate = (dist_dir / full_path).resolve()
                if candidate.is_relative_to(dist_dir) and candidate.is_file() and not candidate.is_symlink():
                    return FileResponse(candidate)
            return FileResponse(index_path, headers={"Content-Security-Policy": csp})

    return app


app = create_app()
