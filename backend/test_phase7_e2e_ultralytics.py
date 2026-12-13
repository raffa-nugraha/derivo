"""End-to-end Phase 7 pipeline test with live Ultralytics check_det_dataset validation."""

import io
import json
import os
import shutil
import tempfile
import time
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import TEMP_SESSIONS_DIR
from app.main import app
from app.services import session_service

# Import Ultralytics validator after app/yolo_service configures YOLO_CONFIG_DIR
from ultralytics.data.utils import check_det_dataset  # noqa: E402

TARGET_CLASSES = ["hard hat", "safety vest", "person"]
CONFIDENCE_THRESHOLD = 0.30


def run_e2e_ultralytics_validation() -> None:
    """Run full load-sample -> auto-label -> filter+manual -> export -> check_det_dataset flow."""
    session_id: str | None = None
    extract_dir: Path | None = None
    stale_dir: Path | None = None

    try:
        # Verify TTL cleanup removes stale session folders while preserving .gitkeep
        stale_dir = TEMP_SESSIONS_DIR / "_test_stale_ttl_session"
        stale_dir.mkdir(parents=True, exist_ok=True)
        old_epoch = time.time() - (48 * 3600)
        os.utime(stale_dir, (old_epoch, old_epoch))
        removed = session_service.cleanup_stale_sessions(max_age_hours=24)
        assert removed >= 1, "Expected cleanup_stale_sessions to remove synthetic stale directory."
        assert not stale_dir.exists(), "Synthetic stale directory was not deleted."
        assert (TEMP_SESSIONS_DIR / ".gitkeep").exists(), ".gitkeep must be preserved."
        print("[PASS] TTL Cleanup: Removed synthetic 48h stale session while preserving .gitkeep")

        with TestClient(app) as client:
            # Step A: Load bundled PPE sample dataset
            load_resp = client.post("/api/sessions/load-sample", json={"sample_name": "ppe"})
            assert load_resp.status_code == 200, f"Step A failed: {load_resp.text}"
            session = load_resp.json()
            session_id = session["session_id"]
            images = session["images"]
            assert len(images) == 6, f"Expected 6 PPE images, got {len(images)}"
            print(f"[PASS] Step A: Loaded 'ppe' sample session {session_id} ({len(images)} images)")

            # Step B: Run live YOLOv8s-Worldv2 auto-labeling
            label_resp = client.post(
                f"/api/sessions/{session_id}/auto-label",
                json={"classes": TARGET_CLASSES, "imgsz": 640},
            )
            assert label_resp.status_code == 200, f"Step B failed: {label_resp.text}"
            labeled = label_resp.json()
            raw_annotations = labeled["annotations"]
            raw_total = sum(len(boxes) for boxes in raw_annotations.values())
            assert raw_total > 0, "Expected non-zero raw AI detections on PPE sample."
            print(
                f"[PASS] Step B: Auto-labeled PPE session -> {raw_total} raw detections "
                f"in {labeled['inference_time_ms']:.2f} ms"
            )

            # Step C: Simulate frontend confidence filtering (>= 0.30) + 1 synthetic manual box, then export
            filtered_annotations: dict[str, list[dict[str, object]]] = {}
            kept_ai_count = 0
            for idx, img in enumerate(images):
                img_id = img["id"]
                kept = [
                    {
                        "class_id": box["class_id"],
                        "class_name": box["class_name"],
                        "bbox": box["bbox"],
                        "confidence": box["confidence"],
                        "source": box["source"],
                    }
                    for box in raw_annotations.get(img_id, [])
                    if box["confidence"] >= CONFIDENCE_THRESHOLD
                ]
                kept_ai_count += len(kept)

                if idx == 0:
                    w = float(img["width"])
                    h = float(img["height"])
                    kept.append(
                        {
                            "class_id": 0,
                            "class_name": "hard hat",
                            "bbox": [round(w * 0.2, 2), round(h * 0.2, 2), round(w * 0.35, 2), round(h * 0.35, 2)],
                            "confidence": 1.0,
                            "source": "manual",
                        }
                    )

                filtered_annotations[img_id] = kept

            export_resp = client.post(
                f"/api/sessions/{session_id}/export",
                json={
                    "classes": TARGET_CLASSES,
                    "annotations": filtered_annotations,
                    "excluded_image_ids": [],
                    "train_ratio": 0.8,
                    "include_empty": True,
                    "include_coco": True,
                    "seed": 42,
                },
            )
            assert export_resp.status_code == 200, f"Step C export failed: {export_resp.text}"
            assert export_resp.headers["content-type"] == "application/zip"
            print(
                f"[PASS] Step C: Exported ZIP ({len(export_resp.content):,} bytes) with "
                f"{kept_ai_count} AI boxes (conf >= 0.30) + 1 manual box"
            )

            # Step D: Extract derivo_dataset_export.zip and validate with Ultralytics check_det_dataset
            extract_dir = Path(tempfile.mkdtemp(prefix="derivo_e2e_export_"))
            with zipfile.ZipFile(io.BytesIO(export_resp.content), mode="r") as archive:
                archive.extractall(extract_dir)

            extracted_yaml = extract_dir / "data.yaml"
            assert extracted_yaml.is_file(), "data.yaml missing from extracted archive."

            # Ultralytics resolves `path: .` relative to CWD, so run check_det_dataset from extract_dir
            prev_cwd = Path.cwd()
            try:
                os.chdir(extract_dir)
                dataset_info = check_det_dataset(str(extracted_yaml))
            finally:
                os.chdir(prev_cwd)
            print(f"[PASS] Step D: Ultralytics check_det_dataset validated {extracted_yaml.name}")

            # Step E: Assert dataset metadata and exact image/label parity
            assert dataset_info["nc"] == 3, f"Expected nc == 3, got {dataset_info['nc']}"
            expected_names = {0: "hard hat", 1: "safety vest", 2: "person"}
            assert dataset_info["names"] == expected_names, (
                f"Expected names {expected_names}, got {dataset_info['names']}"
            )

            total_checked_images = 0
            for split in ("train", "val"):
                img_dir = extract_dir / split / "images"
                lbl_dir = extract_dir / split / "labels"
                assert img_dir.is_dir(), f"Missing {split}/images directory."
                assert lbl_dir.is_dir(), f"Missing {split}/labels directory."
                split_images = sorted(p for p in img_dir.iterdir() if p.is_file())
                assert len(split_images) > 0, f"Expected images in {split}/images."
                for img_file in split_images:
                    matching_label = lbl_dir / f"{img_file.stem}.txt"
                    assert matching_label.is_file(), (
                        f"Missing matching label file for {split}/images/{img_file.name}"
                    )
                total_checked_images += len(split_images)

            assert total_checked_images == 6, (
                f"Expected 6 exported images across train/val, found {total_checked_images}"
            )

            coco_path = extract_dir / "annotations_coco.json"
            assert coco_path.is_file(), "annotations_coco.json missing from extracted archive."
            coco_data = json.loads(coco_path.read_text(encoding="utf-8"))
            assert len(coco_data["images"]) == 6
            assert len(coco_data["annotations"]) == kept_ai_count + 1
            print(
                f"[PASS] Step E: Verified nc=3, names={expected_names}, 6/6 image-to-label matches, "
                f"and COCO JSON ({len(coco_data['annotations'])} annotations)"
            )
    finally:
        # Step F: Clean up extracted temporary directory and backend test session
        if extract_dir is not None and extract_dir.exists():
            shutil.rmtree(extract_dir, ignore_errors=True)
        if session_id is not None:
            session_path = TEMP_SESSIONS_DIR / session_id
            if session_path.exists():
                shutil.rmtree(session_path, ignore_errors=True)
        if stale_dir is not None and stale_dir.exists():
            shutil.rmtree(stale_dir, ignore_errors=True)

        remaining = [p.name for p in TEMP_SESSIONS_DIR.iterdir()]
        assert remaining == [".gitkeep"], f"Expected only .gitkeep in temp_sessions, found {remaining}"
        print("[PASS] Step F: Cleaned up extracted archive and test session; temp_sessions contains only .gitkeep")

    print("ALL PHASE 7 E2E ULTRALYTICS VALIDATION CHECKS PASSED.")


if __name__ == "__main__":
    run_e2e_ultralytics_validation()
