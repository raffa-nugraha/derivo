"""Session management and media ingestion service (images, video, samples)."""

import io
import math
import re
import shutil
import time
from pathlib import Path
from uuid import uuid4

import cv2
from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import (
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_VIDEO_EXTENSIONS,
    MAX_IMAGES_PER_SESSION,
    MAX_UPLOAD_SIZE_BYTES,
    MAX_UPLOAD_SIZE_MB,
    MAX_VIDEO_FRAMES,
    SAMPLE_DATASETS,
    SAMPLE_DATASETS_DIR,
    TEMP_SESSIONS_DIR,
)
from app.schemas.session import ImageMetadata, SampleDatasetInfo, SessionResponse

SESSION_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
SAFE_FILENAME_PATTERN = re.compile(r"[^A-Za-z0-9_-]+")
VIDEO_READ_CHUNK_SIZE = 1024 * 1024  # 1 MiB


def _build_image_url(session_id: str, filename: str) -> str:
    """Return the API-proxied static URL for a session image."""
    return f"/api/session-files/{session_id}/images/{filename}"


def _sanitize_stem(filename: str) -> str:
    """Sanitize a filename stem to safe ASCII characters."""
    stem = Path(filename).stem
    cleaned = SAFE_FILENAME_PATTERN.sub("_", stem).strip("_")
    return (cleaned[:64] or "image")


def _validate_session_id(session_id: str) -> Path:
    """Validate session_id against path traversal and return its resolved directory."""
    if not SESSION_ID_PATTERN.match(session_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid session ID format. Only alphanumeric characters, hyphens, and underscores are allowed.",
        )

    sessions_root = TEMP_SESSIONS_DIR.resolve()
    session_dir = (sessions_root / session_id).resolve()

    if session_dir.parent != sessions_root:
        raise HTTPException(status_code=400, detail="Invalid session directory path.")

    return session_dir


def _save_metadata(session_dir: Path, session: SessionResponse) -> None:
    """Persist SessionResponse metadata to metadata.json inside the session folder."""
    metadata_path = session_dir / "metadata.json"
    metadata_path.write_text(session.model_dump_json(indent=2), encoding="utf-8")


def _save_normalized_image(raw_bytes: bytes, dest_path: Path, ext: str) -> tuple[int, int]:
    """Normalize EXIF orientation with Pillow, save to dest_path, and return (width, height)."""
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            normalized = ImageOps.exif_transpose(img)
            if ext in (".jpg", ".jpeg"):
                if normalized.mode != "RGB":
                    normalized = normalized.convert("RGB")
                normalized.save(dest_path, format="JPEG", quality=95)
            elif ext == ".png":
                normalized.save(dest_path, format="PNG")
            elif ext == ".webp":
                if normalized.mode not in ("RGB", "RGBA"):
                    normalized = normalized.convert("RGB")
                normalized.save(dest_path, format="WEBP", quality=92)
            else:
                raise HTTPException(status_code=400, detail=f"Unsupported image extension '{ext}'.")
            return normalized.size
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Failed to decode uploaded image '{dest_path.name}': {exc}",
        ) from exc


def create_session_from_images(files: list[UploadFile]) -> SessionResponse:
    """Validate and ingest uploaded images into a new isolated session."""
    if not files:
        raise HTTPException(status_code=400, detail="At least one image file must be uploaded.")

    if len(files) > MAX_IMAGES_PER_SESSION:
        raise HTTPException(
            status_code=400,
            detail=f"Too many images uploaded. Maximum allowed per session is {MAX_IMAGES_PER_SESSION}.",
        )

    # Validate extensions upfront before allocating disk space
    validated_files: list[tuple[UploadFile, str, str]] = []
    for upload in files:
        original_name = Path(upload.filename or "").name
        if not original_name:
            raise HTTPException(status_code=400, detail="One or more uploaded files are missing a filename.")
        ext = Path(original_name).suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            allowed_str = ", ".join(sorted(ALLOWED_IMAGE_EXTENSIONS))
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file extension '{ext or '(none)'}' for '{original_name}'. Allowed extensions: {allowed_str}.",
            )
        validated_files.append((upload, original_name, ext))

    session_id = uuid4().hex[:12]
    TEMP_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    session_dir = TEMP_SESSIONS_DIR / session_id
    images_dir = session_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    total_bytes = 0
    images_meta: list[ImageMetadata] = []

    try:
        for index, (upload, original_name, ext) in enumerate(validated_files, start=1):
            raw_bytes = upload.file.read()
            if not raw_bytes:
                raise HTTPException(
                    status_code=400,
                    detail=f"Uploaded image file '{original_name}' is empty.",
                )

            total_bytes += len(raw_bytes)
            if total_bytes > MAX_UPLOAD_SIZE_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"Total upload size exceeds the {MAX_UPLOAD_SIZE_MB} MB limit per session.",
                )

            sanitized_stem = _sanitize_stem(original_name)
            saved_filename = f"{index:03d}_{sanitized_stem}{ext}"
            dest_path = images_dir / saved_filename

            width, height = _save_normalized_image(raw_bytes, dest_path, ext)
            size_bytes = dest_path.stat().st_size

            images_meta.append(
                ImageMetadata(
                    id=str(uuid4()),
                    filename=saved_filename,
                    width=width,
                    height=height,
                    url=_build_image_url(session_id, saved_filename),
                    size_bytes=size_bytes,
                )
            )

        session = SessionResponse(
            session_id=session_id,
            session_name=f"Image Upload ({len(images_meta)} images)",
            source_type="images",
            images=images_meta,
            default_classes=None,
        )
        _save_metadata(session_dir, session)
        return session
    except Exception:
        shutil.rmtree(session_dir, ignore_errors=True)
        raise


def create_session_from_video(
    file: UploadFile,
    interval_sec: float = 1.0,
    max_frames: int = 100,
) -> SessionResponse:
    """Validate an uploaded .mp4 video, extract keyframes at interval_sec, and build a session."""
    original_name = Path(file.filename or "").name
    if not original_name:
        raise HTTPException(status_code=400, detail="Uploaded video is missing a filename.")

    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported video format '{ext or '(none)'}'. Only .mp4 videos are supported.",
        )

    if not math.isfinite(interval_sec) or interval_sec < 0.1:
        raise HTTPException(
            status_code=400,
            detail="Frame extraction interval (interval_sec) must be at least 0.1 seconds.",
        )

    if max_frames < 1 or max_frames > MAX_VIDEO_FRAMES:
        raise HTTPException(
            status_code=400,
            detail=f"max_frames must be between 1 and {MAX_VIDEO_FRAMES}.",
        )

    session_id = uuid4().hex[:12]
    TEMP_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    session_dir = TEMP_SESSIONS_DIR / session_id
    images_dir = session_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)
    temp_video_path = session_dir / "_upload_temp.mp4"

    cap: cv2.VideoCapture | None = None
    succeeded = False

    try:
        total_bytes = 0
        with temp_video_path.open("wb") as video_out:
            while True:
                chunk = file.file.read(VIDEO_READ_CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_SIZE_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Video file exceeds the {MAX_UPLOAD_SIZE_MB} MB upload limit.",
                    )
                video_out.write(chunk)

        if total_bytes == 0:
            raise HTTPException(status_code=400, detail="Uploaded .mp4 video file is empty.")

        cap = cv2.VideoCapture(str(temp_video_path))
        if not cap.isOpened():
            raise HTTPException(
                status_code=400,
                detail="Failed to open the uploaded .mp4 video. The file may be corrupted or use an unsupported codec.",
            )

        fps = float(cap.get(cv2.CAP_PROP_FPS))
        if not math.isfinite(fps) or fps <= 0.0:
            fps = 30.0

        images_meta: list[ImageMetadata] = []
        frame_index = 0
        next_target_sec = 0.0

        while len(images_meta) < max_frames:
            ok, frame = cap.read()
            if not ok or frame is None:
                break

            current_sec = frame_index / fps
            if current_sec + 1e-6 >= next_target_sec:
                extracted_num = len(images_meta) + 1
                filename = f"frame_{extracted_num:04d}.jpg"
                dest_path = images_dir / filename

                written = cv2.imwrite(
                    str(dest_path),
                    frame,
                    [cv2.IMWRITE_JPEG_QUALITY, 92],
                )
                if not written:
                    raise HTTPException(
                        status_code=500,
                        detail=f"Failed to encode extracted video frame '{filename}'.",
                    )

                height, width = frame.shape[:2]
                size_bytes = dest_path.stat().st_size
                images_meta.append(
                    ImageMetadata(
                        id=str(uuid4()),
                        filename=filename,
                        width=int(width),
                        height=int(height),
                        url=_build_image_url(session_id, filename),
                        size_bytes=size_bytes,
                    )
                )
                next_target_sec += interval_sec

            frame_index += 1

        if not images_meta:
            raise HTTPException(
                status_code=400,
                detail="No readable video frames could be extracted from the uploaded .mp4 file.",
            )

        session = SessionResponse(
            session_id=session_id,
            session_name=f"Video: {original_name}",
            source_type="video",
            images=images_meta,
            default_classes=None,
        )
        _save_metadata(session_dir, session)
        succeeded = True
        return session
    finally:
        if cap is not None:
            cap.release()
        if temp_video_path.exists():
            temp_video_path.unlink(missing_ok=True)
        if not succeeded:
            shutil.rmtree(session_dir, ignore_errors=True)


def _list_sample_image_files(sample_name: str) -> list[Path]:
    """Return sorted valid image files inside a bundled sample dataset folder."""
    sample_dir = SAMPLE_DATASETS_DIR / sample_name
    if not sample_dir.is_dir():
        return []
    return sorted(
        p
        for p in sample_dir.iterdir()
        if p.is_file() and p.suffix.lower() in ALLOWED_IMAGE_EXTENSIONS
    )


def list_available_samples() -> list[SampleDatasetInfo]:
    """Return metadata and actual on-disk image counts for all bundled sample datasets."""
    samples: list[SampleDatasetInfo] = []
    for sample_name, cfg in SAMPLE_DATASETS.items():
        image_files = _list_sample_image_files(sample_name)
        samples.append(
            SampleDatasetInfo(
                sample_name=sample_name,
                title=cfg["title"],
                image_count=len(image_files),
                default_classes=list(cfg["default_classes"]),
            )
        )
    return samples


def create_session_from_sample(sample_name: str) -> SessionResponse:
    """Copy a bundled sample dataset into a new isolated session directory."""
    if sample_name not in SAMPLE_DATASETS:
        valid_keys = ", ".join(sorted(SAMPLE_DATASETS.keys()))
        raise HTTPException(
            status_code=400,
            detail=f"Invalid sample dataset '{sample_name}'. Available samples: {valid_keys}.",
        )

    sample_files = _list_sample_image_files(sample_name)
    if not sample_files:
        raise HTTPException(
            status_code=404,
            detail=f"Sample dataset '{sample_name}' currently has no images available.",
        )

    sample_cfg = SAMPLE_DATASETS[sample_name]
    session_id = uuid4().hex[:12]
    TEMP_SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    session_dir = TEMP_SESSIONS_DIR / session_id
    images_dir = session_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    images_meta: list[ImageMetadata] = []

    try:
        for src_path in sample_files:
            dest_path = images_dir / src_path.name
            shutil.copy2(src_path, dest_path)

            with Image.open(dest_path) as img:
                width, height = img.size

            images_meta.append(
                ImageMetadata(
                    id=str(uuid4()),
                    filename=dest_path.name,
                    width=int(width),
                    height=int(height),
                    url=_build_image_url(session_id, dest_path.name),
                    size_bytes=dest_path.stat().st_size,
                )
            )

        session = SessionResponse(
            session_id=session_id,
            session_name=f"Sample: {sample_cfg['title']}",
            source_type="sample",
            images=images_meta,
            default_classes=list(sample_cfg["default_classes"]),
        )
        _save_metadata(session_dir, session)
        return session
    except Exception:
        shutil.rmtree(session_dir, ignore_errors=True)
        raise


def get_session(session_id: str) -> SessionResponse:
    """Safely look up and return an existing session from metadata.json."""
    session_dir = _validate_session_id(session_id)
    metadata_path = session_dir / "metadata.json"

    if not metadata_path.is_file():
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")

    return SessionResponse.model_validate_json(metadata_path.read_text(encoding="utf-8"))


def get_session_images_dir(session_id: str) -> Path:
    """Return the validated images directory path for an existing session."""
    session_dir = _validate_session_id(session_id)
    images_dir = session_dir / "images"
    if not images_dir.is_dir():
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' images directory not found.")
    return images_dir


def cleanup_stale_sessions(max_age_hours: int = 24) -> int:
    """Remove temporary session directories older than max_age_hours while preserving .gitkeep."""
    if max_age_hours < 0 or not TEMP_SESSIONS_DIR.is_dir():
        return 0

    cutoff_epoch = time.time() - (max_age_hours * 3600)
    removed_count = 0

    for entry in TEMP_SESSIONS_DIR.iterdir():
        if entry.name == ".gitkeep" or not entry.is_dir():
            continue

        try:
            metadata_path = entry / "metadata.json"
            reference_mtime = (
                metadata_path.stat().st_mtime
                if metadata_path.is_file()
                else entry.stat().st_mtime
            )
            if reference_mtime < cutoff_epoch:
                shutil.rmtree(entry, ignore_errors=True)
                removed_count += 1
        except OSError:
            continue

    return removed_count
