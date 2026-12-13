"""Pydantic schemas for data ingestion and session management."""

from typing import Literal

from pydantic import BaseModel, Field


class ImageMetadata(BaseModel):
    """Metadata for a single image stored inside a session."""

    id: str = Field(..., description="Unique identifier for the image within the session.")
    filename: str = Field(..., description="Sanitized stored filename on disk.")
    width: int = Field(..., ge=1, description="Image width in pixels after EXIF normalization.")
    height: int = Field(..., ge=1, description="Image height in pixels after EXIF normalization.")
    url: str = Field(..., description="Relative API URL to serve the image file.")
    size_bytes: int = Field(..., ge=1, description="Stored file size in bytes.")


class SessionResponse(BaseModel):
    """Response payload describing a created or retrieved annotation session."""

    session_id: str = Field(..., description="Unique session identifier.")
    session_name: str = Field(..., description="Human-readable session label.")
    source_type: Literal["images", "video", "sample"] = Field(
        ..., description="Data ingestion mode used to create the session."
    )
    images: list[ImageMetadata] = Field(..., description="Ordered list of session images.")
    default_classes: list[str] | None = Field(
        default=None,
        description="Optional preset target classes (populated for sample datasets).",
    )


class LoadSampleRequest(BaseModel):
    """Request payload for loading a built-in sample dataset into a new session."""

    sample_name: Literal["ppe", "waste"] = Field(
        ..., description="Identifier of the bundled sample dataset to load."
    )


class SampleDatasetInfo(BaseModel):
    """Summary metadata for a bundled sample dataset."""

    sample_name: Literal["ppe", "waste"] = Field(..., description="Sample dataset identifier.")
    title: str = Field(..., description="Display title of the sample dataset.")
    image_count: int = Field(..., ge=0, description="Actual number of available sample images.")
    default_classes: list[str] = Field(..., description="Default target classes for this sample.")
