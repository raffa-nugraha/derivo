"""API router for zero-shot YOLO-World auto-labeling inference."""

from fastapi import APIRouter, HTTPException

from app.schemas.inference import AutoLabelRequest, AutoLabelResponse
from app.services import session_service
from app.services.yolo_service import yolo_service

router = APIRouter(prefix="/api", tags=["inference"])


@router.post("/sessions/{session_id}/auto-label", response_model=AutoLabelResponse)
def auto_label_session(session_id: str, payload: AutoLabelRequest) -> AutoLabelResponse:
    """Run zero-shot YOLOv8s-Worldv2 detection across all images in a session."""
    if not yolo_service.is_loaded:
        raise HTTPException(
            status_code=503,
            detail="YOLO-World inference model is not loaded yet. Please retry shortly.",
        )

    session = session_service.get_session(session_id)
    session_images_dir = session_service.get_session_images_dir(session_id)

    annotations, inference_time_ms = yolo_service.predict_session_images(
        images=session.images,
        session_images_dir=session_images_dir,
        classes=payload.classes,
        imgsz=payload.imgsz,
    )

    return AutoLabelResponse(
        session_id=session_id,
        classes=payload.classes,
        imgsz=payload.imgsz,
        inference_time_ms=inference_time_ms,
        annotations=annotations,
    )
