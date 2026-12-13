"""Pydantic schemas for zero-shot YOLO-World auto-labeling inference."""

from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator

MAX_TARGET_CLASSES = 50


class AutoLabelRequest(BaseModel):
    """Request payload for running open-vocabulary auto-labeling on a session."""

    classes: list[str] = Field(
        ...,
        description="Target class text prompts (1 to 50 non-empty classes).",
    )
    imgsz: Literal[640, 1280] = Field(
        default=640,
        description="Inference input resolution in pixels (640 for speed, 1280 for high detail).",
    )

    @field_validator("classes")
    @classmethod
    def validate_classes(cls, raw_classes: list[str]) -> list[str]:
        """Strip whitespace, deduplicate preserving order, and enforce count bounds."""
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in raw_classes:
            normalized = item.strip()
            if not normalized:
                continue
            key = normalized.lower()
            if key not in seen:
                seen.add(key)
                cleaned.append(normalized)

        if not cleaned:
            raise ValueError("At least one non-empty target class is required.")
        if len(cleaned) > MAX_TARGET_CLASSES:
            raise ValueError(f"A maximum of {MAX_TARGET_CLASSES} target classes is allowed.")
        return cleaned


class DetectionBox(BaseModel):
    """Single bounding box detection in original image pixel coordinates."""

    id: str = Field(
        default_factory=lambda: str(uuid4()),
        description="Unique UUID4 identifier for this detection box.",
    )
    class_id: int = Field(..., ge=0, description="Zero-based class index matching request classes.")
    class_name: str = Field(..., description="Resolved target class label.")
    bbox: list[float] = Field(
        ...,
        min_length=4,
        max_length=4,
        description="Bounding box [x1, y1, x2, y2] in original image pixel coordinates.",
    )
    confidence: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Detection confidence score in [0.0, 1.0].",
    )
    source: Literal["ai", "manual"] = Field(
        default="ai",
        description="Origin of the bounding box annotation.",
    )


class AutoLabelResponse(BaseModel):
    """Response payload containing zero-shot detections for every image in a session."""

    session_id: str = Field(..., description="Session identifier.")
    classes: list[str] = Field(..., description="Target class prompts used during inference.")
    imgsz: int = Field(..., description="Inference image resolution used.")
    inference_time_ms: float = Field(
        ..., ge=0.0, description="Total elapsed inference duration in milliseconds."
    )
    annotations: dict[str, list[DetectionBox]] = Field(
        ..., description="Mapping of image ID to detected bounding boxes."
    )
