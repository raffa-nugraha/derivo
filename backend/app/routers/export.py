"""API router for YOLO and COCO dataset .zip archive export."""

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.schemas.export import ExportRequest
from app.services import export_service

router = APIRouter(prefix="/api", tags=["export"])


@router.post("/sessions/{session_id}/export")
def export_session_dataset(session_id: str, payload: ExportRequest) -> StreamingResponse:
    """Export filtered session images and labels as a downloadable .zip archive."""
    zip_buffer = export_service.build_dataset_zip(session_id=session_id, request=payload)
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="derivo_dataset_export.zip"',
        },
    )
