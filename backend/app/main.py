"""FastAPI application entrypoint for Derivo."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import APP_NAME, MODEL_NAME, TEMP_SESSIONS_DIR
from app.routers import export, inference, sessions
from app.services import session_service
from app.services.yolo_service import yolo_service


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize directories, prune stale sessions, and preload YOLOv8s-Worldv2 on startup."""
    TEMP_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    session_service.cleanup_stale_sessions()
    yolo_service.load_model()
    yield


app = FastAPI(title=APP_NAME, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

TEMP_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
app.mount(
    "/api/session-files",
    StaticFiles(directory=str(TEMP_SESSIONS_DIR)),
    name="session-files",
)

app.include_router(sessions.router)
app.include_router(inference.router)
app.include_router(export.router)


@app.get("/api/health")
def health_check() -> dict[str, str | bool]:
    """Return service health metadata, model readiness, and active inference device."""
    return {
        "status": "ok",
        "app": "Derivo",
        "model": MODEL_NAME,
        "model_loaded": yolo_service.is_loaded,
        "device": yolo_service.device,
    }
