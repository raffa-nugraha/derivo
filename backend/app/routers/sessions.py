"""API router for data ingestion and session management endpoints."""

from fastapi import APIRouter, File, Form, UploadFile

from app.schemas.session import LoadSampleRequest, SampleDatasetInfo, SessionResponse
from app.services import session_service

router = APIRouter(prefix="/api", tags=["sessions"])


@router.get("/samples", response_model=list[SampleDatasetInfo])
def get_samples() -> list[SampleDatasetInfo]:
    """List bundled sample datasets with actual image counts and default classes."""
    return session_service.list_available_samples()


@router.post("/sessions/upload-images", response_model=SessionResponse)
def upload_images(files: list[UploadFile] = File(...)) -> SessionResponse:
    """Create a new annotation session from uploaded image files."""
    return session_service.create_session_from_images(files)


@router.post("/sessions/upload-video", response_model=SessionResponse)
def upload_video(
    file: UploadFile = File(...),
    interval_sec: float = Form(1.0),
    max_frames: int = Form(100),
) -> SessionResponse:
    """Create a new annotation session by extracting frames from an uploaded .mp4 video."""
    return session_service.create_session_from_video(
        file=file,
        interval_sec=interval_sec,
        max_frames=max_frames,
    )


@router.post("/sessions/load-sample", response_model=SessionResponse)
def load_sample(payload: LoadSampleRequest) -> SessionResponse:
    """Create a new isolated session preloaded with a bundled sample dataset."""
    return session_service.create_session_from_sample(payload.sample_name)


@router.get("/sessions/{session_id}", response_model=SessionResponse)
def retrieve_session(session_id: str) -> SessionResponse:
    """Retrieve metadata for an existing annotation session."""
    return session_service.get_session(session_id)
