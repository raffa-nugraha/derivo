"""Centralized configuration constants for the Derivo backend."""

from pathlib import Path
from typing import Literal, TypedDict

APP_NAME: str = "Derivo API"
MODEL_NAME: str = "yolov8s-worldv2.pt"

MAX_IMAGES_PER_SESSION: int = 100
MAX_UPLOAD_SIZE_MB: int = 200
MAX_UPLOAD_SIZE_BYTES: int = MAX_UPLOAD_SIZE_MB * 1024 * 1024
MAX_VIDEO_FRAMES: int = 100

ALLOWED_IMAGE_EXTENSIONS: frozenset[str] = frozenset({".jpg", ".jpeg", ".png", ".webp"})
ALLOWED_VIDEO_EXTENSIONS: frozenset[str] = frozenset({".mp4"})

BASE_DIR: Path = Path(__file__).resolve().parent.parent
MODEL_PATH: Path = BASE_DIR / MODEL_NAME
WEIGHTS_DIR: Path = BASE_DIR / "weights"
TEMP_SESSIONS_DIR: Path = BASE_DIR / "temp_sessions"
SAMPLE_DATASETS_DIR: Path = BASE_DIR / "sample_datasets"

SampleDatasetKey = Literal["ppe", "waste"]


class SampleDatasetConfig(TypedDict):
    """Metadata configuration for a bundled sample dataset."""

    title: str
    default_classes: list[str]


SAMPLE_DATASETS: dict[SampleDatasetKey, SampleDatasetConfig] = {
    "ppe": {
        "title": "Industrial PPE",
        "default_classes": ["hard hat", "safety vest", "person"],
    },
    "waste": {
        "title": "Waste Sorting",
        "default_classes": ["plastic bottle", "cardboard box", "aluminum can"],
    },
}
