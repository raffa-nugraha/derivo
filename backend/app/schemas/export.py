"""Pydantic schemas for YOLO and COCO dataset archive export."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator

MAX_EXPORT_CLASSES = 50


class ExportBox(BaseModel):
    """Single filtered bounding box payload submitted for dataset export."""

    class_id: int = Field(..., ge=0, description="Zero-based class index matching request classes.")
    class_name: str = Field(..., description="Resolved class label.")
    bbox: list[float] = Field(
        ...,
        min_length=4,
        max_length=4,
        description="Bounding box [x1, y1, x2, y2] in original image pixel coordinates.",
    )
    confidence: float = Field(
        default=1.0,
        ge=0.0,
        le=1.0,
        description="Detection confidence score in [0.0, 1.0].",
    )
    source: Literal["ai", "manual"] = Field(
        default="ai",
        description="Origin of the bounding box annotation.",
    )


class ExportRequest(BaseModel):
    """Request payload for packaging a session into a YOLO (.zip) dataset archive."""

    classes: list[str] = Field(..., description="Ordered list of class names (non-empty).")
    annotations: dict[str, list[ExportBox]] = Field(
        default_factory=dict,
        description="Filtered annotations keyed by image_id.",
    )
    excluded_image_ids: list[str] = Field(
        default_factory=list,
        description="Image IDs excluded from the exported archive.",
    )
    train_ratio: float = Field(
        default=0.8,
        ge=0.1,
        le=1.0,
        description="Fraction of eligible images assigned to the train split (0.1 to 1.0).",
    )
    include_empty: bool = Field(
        default=True,
        description="Whether to include images with zero valid bounding boxes as background examples.",
    )
    include_coco: bool = Field(
        default=False,
        description="Whether to include annotations_coco.json alongside YOLO labels.",
    )
    seed: int | None = Field(
        default=42,
        description="Optional deterministic random seed for train/val shuffling.",
    )

    @field_validator("classes")
    @classmethod
    def validate_classes(cls, raw_classes: list[str]) -> list[str]:
        """Strip whitespace and ensure at least one non-empty class name is provided."""
        cleaned = [item.strip() for item in raw_classes if item.strip()]
        if not cleaned:
            raise ValueError("At least one non-empty class name is required for export.")
        if len(cleaned) > MAX_EXPORT_CLASSES:
            raise ValueError(f"A maximum of {MAX_EXPORT_CLASSES} classes is allowed for export.")
        return cleaned
