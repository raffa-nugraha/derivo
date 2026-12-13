"""End-to-end Phase 3 API verification using FastAPI TestClient."""

import io
import shutil
import tempfile
from collections import Counter
from pathlib import Path
from uuid import UUID

import cv2
import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from app.config import SAMPLE_DATASETS, TEMP_SESSIONS_DIR
from app.main import app


def _make_test_jpeg(width: int, height: int, color: tuple[int, int, int], exif_orientation: int | None = None) -> bytes:
    """Create an in-memory JPEG image with optional EXIF orientation tag."""
    img = Image.new("RGB", (width, height), color=color)
    buf = io.BytesIO()
    if exif_orientation is not None:
        exif = img.getexif()
        exif[0x0112] = exif_orientation
        img.save(buf, format="JPEG", exif=exif)
    else:
        img.save(buf, format="JPEG")
    return buf.getvalue()


def _make_test_mp4(duration_sec: float = 2.0, fps: int = 20, width: int = 320, height: int = 240) -> bytes:
    """Synthesize a tiny OpenCV .mp4 video and return its raw bytes."""
    total_frames = int(round(duration_sec * fps))
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
        tmp_path = Path(tmp.name)

    try:
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(tmp_path), fourcc, float(fps), (width, height))
        assert writer.isOpened(), "Failed to initialize OpenCV VideoWriter for synthetic test video."
        for idx in range(total_frames):
            frame = np.zeros((height, width, 3), dtype=np.uint8)
            frame[:, :, 0] = (idx * 6) % 256
            frame[:, :, 1] = 120
            frame[:, :, 2] = 200 - ((idx * 4) % 200)
            cv2.rectangle(frame, (40 + idx * 2, 40), (140 + idx * 2, 160), (255, 255, 255), -1)
            writer.write(frame)
        writer.release()
        return tmp_path.read_bytes()
    finally:
        tmp_path.unlink(missing_ok=True)


def run_verification() -> None:
    """Run all Phase 3 API checks and clean up temporary sessions afterwards."""
    created_session_ids: list[str] = []

    try:
        with TestClient(app) as client:
            # 1. Health check
            health_resp = client.get("/api/health")
            assert health_resp.status_code == 200, f"Health check failed: {health_resp.text}"
            health = health_resp.json()
            assert health["status"] == "ok"
            assert health["app"] == "Derivo"
            assert health["model"] == "yolov8s-worldv2.pt"
            assert health["model_loaded"] is True
            assert health["device"] in ("cpu", "cuda")
            print(f"[PASS] 1. GET /api/health -> {health}")

            # 2. List samples
            samples_resp = client.get("/api/samples")
            assert samples_resp.status_code == 200, f"GET /api/samples failed: {samples_resp.text}"
            samples = {item["sample_name"]: item for item in samples_resp.json()}
            assert set(samples.keys()) == {"ppe", "waste"}
            for key in ("ppe", "waste"):
                assert samples[key]["image_count"] == 6, (
                    f"Expected 6 images for '{key}', found {samples[key]['image_count']}"
                )
                assert samples[key]["default_classes"] == SAMPLE_DATASETS[key]["default_classes"]
            print(
                f"[PASS] 2. GET /api/samples -> ppe={samples['ppe']['image_count']} images, "
                f"waste={samples['waste']['image_count']} images"
            )

            # 3 & 4. Load both sample datasets, verify static file URLs, and run real YOLO-World auto-label
            for sample_name in ("ppe", "waste"):
                load_resp = client.post("/api/sessions/load-sample", json={"sample_name": sample_name})
                assert load_resp.status_code == 200, f"Load sample '{sample_name}' failed: {load_resp.text}"
                session = load_resp.json()
                session_id = session["session_id"]
                created_session_ids.append(session_id)

                assert session["source_type"] == "sample"
                assert session["default_classes"] == SAMPLE_DATASETS[sample_name]["default_classes"]
                assert len(session["images"]) == 6

                # Verify GET /api/sessions/{session_id}
                get_resp = client.get(f"/api/sessions/{session_id}")
                assert get_resp.status_code == 200
                assert get_resp.json()["session_id"] == session_id

                # Verify every image URL returns 200 OK
                image_bounds: dict[str, tuple[int, int]] = {}
                for img_meta in session["images"]:
                    assert img_meta["url"] == f"/api/session-files/{session_id}/images/{img_meta['filename']}"
                    file_resp = client.get(img_meta["url"])
                    assert file_resp.status_code == 200, f"Static image fetch failed: {img_meta['url']}"
                    assert len(file_resp.content) == img_meta["size_bytes"]
                    image_bounds[img_meta["id"]] = (img_meta["width"], img_meta["height"])

                print(f"[PASS] 3. Sample '{sample_name}' loaded (session={session_id}) and all 6 image URLs returned 200 OK")

                # Run real YOLO-World auto-labeling
                label_resp = client.post(
                    f"/api/sessions/{session_id}/auto-label",
                    json={"classes": session["default_classes"], "imgsz": 640},
                )
                assert label_resp.status_code == 200, f"Auto-label '{sample_name}' failed: {label_resp.text}"
                labeled = label_resp.json()
                assert labeled["session_id"] == session_id
                assert labeled["classes"] == session["default_classes"]
                assert labeled["imgsz"] == 640
                assert labeled["inference_time_ms"] > 0

                annotations = labeled["annotations"]
                assert set(annotations.keys()) == set(image_bounds.keys())

                total_boxes = 0
                class_counts: Counter[str] = Counter()
                for img_id, boxes in annotations.items():
                    max_w, max_h = image_bounds[img_id]
                    for box in boxes:
                        UUID(box["id"], version=4)
                        assert box["source"] == "ai"
                        assert 0 <= box["class_id"] < len(session["default_classes"])
                        assert box["class_name"] == session["default_classes"][box["class_id"]]
                        assert 0.0 <= box["confidence"] <= 1.0
                        x1, y1, x2, y2 = box["bbox"]
                        assert 0.0 <= x1 < x2 <= float(max_w), f"Invalid x bounds {box['bbox']} vs width {max_w}"
                        assert 0.0 <= y1 < y2 <= float(max_h), f"Invalid y bounds {box['bbox']} vs height {max_h}"
                        total_boxes += 1
                        class_counts[box["class_name"]] += 1

                assert total_boxes > 0, f"Expected non-zero YOLO-World detections for '{sample_name}'"
                print(
                    f"[PASS] 4. Auto-label '{sample_name}' -> {total_boxes} detections in "
                    f"{labeled['inference_time_ms']:.2f} ms | breakdown: {dict(class_counts)}"
                )

            # Verify missing/invalid session handling
            assert client.get("/api/sessions/nonexistent_session_123").status_code == 404
            assert client.get("/api/sessions/bad$id").status_code == 400

            # 5. Image upload (valid + EXIF orientation normalization + invalid extension rejection)
            img1_bytes = _make_test_jpeg(160, 120, (250, 204, 21))
            # 200x100 rotated 90 deg CW (EXIF orientation=6) should become 100x200 after exif_transpose
            img2_bytes = _make_test_jpeg(200, 100, (96, 165, 250), exif_orientation=6)

            upload_resp = client.post(
                "/api/sessions/upload-images",
                files=[
                    ("files", ("sample_a.jpg", img1_bytes, "image/jpeg")),
                    ("files", ("rotated_b.jpg", img2_bytes, "image/jpeg")),
                ],
            )
            assert upload_resp.status_code == 200, f"Upload images failed: {upload_resp.text}"
            img_session = upload_resp.json()
            created_session_ids.append(img_session["session_id"])
            assert img_session["source_type"] == "images"
            assert len(img_session["images"]) == 2
            assert img_session["images"][0]["filename"].startswith("001_")
            assert img_session["images"][1]["filename"].startswith("002_")
            assert (img_session["images"][1]["width"], img_session["images"][1]["height"]) == (100, 200)

            bad_upload_resp = client.post(
                "/api/sessions/upload-images",
                files=[("files", ("not_an_image.txt", b"hello world", "text/plain"))],
            )
            assert bad_upload_resp.status_code == 400, (
                f"Expected 400 on invalid extension, got {bad_upload_resp.status_code}"
            )
            print("[PASS] 5. POST /api/sessions/upload-images valid upload, EXIF transpose, and 400 rejection verified")

            # 6. Video upload on synthetic 2-second .mp4
            video_bytes = _make_test_mp4(duration_sec=2.0, fps=20)
            video_resp = client.post(
                "/api/sessions/upload-video",
                files={"file": ("synthetic_demo.mp4", video_bytes, "video/mp4")},
                data={"interval_sec": "1.0", "max_frames": "10"},
            )
            assert video_resp.status_code == 200, f"Upload video failed: {video_resp.text}"
            vid_session = video_resp.json()
            vid_session_id = vid_session["session_id"]
            created_session_ids.append(vid_session_id)
            assert vid_session["source_type"] == "video"
            assert len(vid_session["images"]) == 2, (
                f"Expected 2 extracted frames from 2s video at 1.0s interval, got {len(vid_session['images'])}"
            )
            assert vid_session["images"][0]["filename"] == "frame_0001.jpg"
            assert vid_session["images"][1]["filename"] == "frame_0002.jpg"
            assert not (TEMP_SESSIONS_DIR / vid_session_id / "_upload_temp.mp4").exists()
            for frame_meta in vid_session["images"]:
                assert client.get(frame_meta["url"]).status_code == 200

            bad_video_resp = client.post(
                "/api/sessions/upload-video",
                files={"file": ("clip.avi", b"fake-avi", "video/x-msvideo")},
                data={"interval_sec": "1.0", "max_frames": "10"},
            )
            assert bad_video_resp.status_code == 400
            print(
                f"[PASS] 6. POST /api/sessions/upload-video extracted {len(vid_session['images'])} frames "
                "and removed temporary .mp4"
            )
    finally:
        # 7. Clean up temporary test sessions
        cleaned = 0
        for sid in created_session_ids:
            session_path = TEMP_SESSIONS_DIR / sid
            if session_path.exists():
                shutil.rmtree(session_path, ignore_errors=True)
                cleaned += 1
        print(f"[PASS] 7. Cleaned up {cleaned} temporary test sessions.")

    print("ALL PHASE 3 API CHECKS PASSED.")


if __name__ == "__main__":
    run_verification()
