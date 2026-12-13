"""End-to-end Phase 6 Export Engine verification using FastAPI TestClient."""

import io
import json
import shutil
import zipfile
from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from app.config import TEMP_SESSIONS_DIR
from app.main import app


def _open_zip_response(response_bytes: bytes) -> zipfile.ZipFile:
    return zipfile.ZipFile(io.BytesIO(response_bytes), mode="r")


def run_export_verification() -> None:
    """Verify YOLO split, label normalization, empty filtering, 100% split, and COCO JSON export."""
    created_session_ids: list[str] = []

    try:
        with TestClient(app) as client:
            # Load bundled PPE sample dataset (6 images)
            load_resp = client.post("/api/sessions/load-sample", json={"sample_name": "ppe"})
            assert load_resp.status_code == 200, f"Failed to load PPE sample: {load_resp.text}"
            session = load_resp.json()
            session_id = session["session_id"]
            created_session_ids.append(session_id)

            classes = session["default_classes"]
            images = session["images"]
            assert len(images) == 6

            # Prepare deterministic annotations: first 5 images have valid boxes, 6th image is empty (background)
            annotations: dict[str, list[dict[str, object]]] = {}
            for idx, img in enumerate(images):
                if idx < 5:
                    w = float(img["width"])
                    h = float(img["height"])
                    annotations[img["id"]] = [
                        {
                            "class_id": 0,
                            "class_name": classes[0],
                            "bbox": [round(w * 0.1, 2), round(h * 0.15, 2), round(w * 0.45, 2), round(h * 0.5, 2)],
                            "confidence": 0.91,
                            "source": "ai",
                        },
                        {
                            "class_id": 2,
                            "class_name": classes[2],
                            "bbox": [round(w * 0.5, 2), round(h * 0.2, 2), round(w * 0.85, 2), round(h * 0.9, 2)],
                            "confidence": 1.0,
                            "source": "manual",
                        },
                    ]
                else:
                    annotations[img["id"]] = []

            # ------------------------------------------------------------------
            # Test 1: 80/20 split with include_empty=True
            # ------------------------------------------------------------------
            resp_80_20 = client.post(
                f"/api/sessions/{session_id}/export",
                json={
                    "classes": classes,
                    "annotations": annotations,
                    "excluded_image_ids": [],
                    "train_ratio": 0.8,
                    "include_empty": True,
                    "include_coco": False,
                    "seed": 42,
                },
            )
            assert resp_80_20.status_code == 200, f"80/20 export failed: {resp_80_20.text}"
            assert resp_80_20.headers["content-type"] == "application/zip"

            with _open_zip_response(resp_80_20.content) as zf:
                names = set(zf.namelist())
                assert "data.yaml" in names
                assert "classes.txt" in names
                assert "annotations_coco.json" not in names

                parsed_yaml = yaml.safe_load(zf.read("data.yaml").decode("utf-8"))
                assert parsed_yaml["path"] == "."
                assert parsed_yaml["train"] == "train/images"
                assert parsed_yaml["val"] == "val/images"
                assert parsed_yaml["nc"] == len(classes)
                assert parsed_yaml["names"] == {0: classes[0], 1: classes[1], 2: classes[2]}

                classes_lines = zf.read("classes.txt").decode("utf-8").splitlines()
                assert classes_lines == classes

                train_imgs = [n for n in names if n.startswith("train/images/")]
                train_lbls = [n for n in names if n.startswith("train/labels/")]
                val_imgs = [n for n in names if n.startswith("val/images/")]
                val_lbls = [n for n in names if n.startswith("val/labels/")]

                assert len(train_imgs) == 5 and len(train_lbls) == 5
                assert len(val_imgs) == 1 and len(val_lbls) == 1

                empty_label_files = 0
                non_empty_label_lines = 0
                for lbl_name in train_lbls + val_lbls:
                    text = zf.read(lbl_name).decode("utf-8")
                    if text == "":
                        empty_label_files += 1
                        continue
                    for line in text.strip().splitlines():
                        tokens = line.split()
                        assert len(tokens) == 5, f"Expected 5 YOLO tokens in {lbl_name}: {line}"
                        cls_id = int(tokens[0])
                        assert 0 <= cls_id < len(classes)
                        coords = [float(t) for t in tokens[1:]]
                        for coord in coords:
                            assert 0.0 <= coord <= 1.0, f"Normalized coord out of [0,1]: {coords}"
                        non_empty_label_lines += 1

                assert empty_label_files == 1, f"Expected 1 empty background .txt file, got {empty_label_files}"
                assert non_empty_label_lines == 10, f"Expected 10 total YOLO box lines, got {non_empty_label_lines}"

            print("[PASS] 1. 80/20 split, data.yaml, classes.txt, empty background .txt, and normalized YOLO lines verified")

            # ------------------------------------------------------------------
            # Test 2: include_empty=False excludes empty images
            # ------------------------------------------------------------------
            resp_no_empty = client.post(
                f"/api/sessions/{session_id}/export",
                json={
                    "classes": classes,
                    "annotations": annotations,
                    "excluded_image_ids": [],
                    "train_ratio": 0.8,
                    "include_empty": False,
                    "include_coco": False,
                    "seed": 42,
                },
            )
            assert resp_no_empty.status_code == 200
            with _open_zip_response(resp_no_empty.content) as zf:
                names = set(zf.namelist())
                all_imgs = [n for n in names if "/images/" in n]
                all_lbls = [n for n in names if "/labels/" in n]
                assert len(all_imgs) == 5, f"Expected 5 non-empty images, got {len(all_imgs)}"
                assert len(all_lbls) == 5
                empty_stem = Path(images[5]["filename"]).stem
                assert all(empty_stem not in n for n in all_imgs)
                for lbl_name in all_lbls:
                    assert zf.read(lbl_name).decode("utf-8").strip() != ""

            print("[PASS] 2. include_empty=False properly excluded background image")

            # ------------------------------------------------------------------
            # Test 3: train_ratio=1.0 puts all images under train/, omits val/, sets data.yaml val=train/images
            # ------------------------------------------------------------------
            resp_100 = client.post(
                f"/api/sessions/{session_id}/export",
                json={
                    "classes": classes,
                    "annotations": annotations,
                    "excluded_image_ids": [images[5]["id"]],
                    "train_ratio": 1.0,
                    "include_empty": True,
                    "include_coco": False,
                    "seed": 42,
                },
            )
            assert resp_100.status_code == 200
            with _open_zip_response(resp_100.content) as zf:
                names = set(zf.namelist())
                assert not any(n.startswith("val/") for n in names), "val/ should be omitted when train_ratio=1.0"
                train_imgs = [n for n in names if n.startswith("train/images/")]
                assert len(train_imgs) == 5
                parsed_yaml = yaml.safe_load(zf.read("data.yaml").decode("utf-8"))
                assert parsed_yaml["train"] == "train/images"
                assert parsed_yaml["val"] == "train/images"

            print("[PASS] 3. train_ratio=1.0 omitted val/, respected excluded_image_ids, and set val: train/images")

            # ------------------------------------------------------------------
            # Test 4: include_coco=True generates valid COCO 1.0 annotations_coco.json
            # ------------------------------------------------------------------
            resp_coco = client.post(
                f"/api/sessions/{session_id}/export",
                json={
                    "classes": classes,
                    "annotations": annotations,
                    "excluded_image_ids": [],
                    "train_ratio": 0.8,
                    "include_empty": True,
                    "include_coco": True,
                    "seed": 42,
                },
            )
            assert resp_coco.status_code == 200
            with _open_zip_response(resp_coco.content) as zf:
                assert "annotations_coco.json" in zf.namelist()
                coco = json.loads(zf.read("annotations_coco.json").decode("utf-8"))
                assert "info" in coco and "licenses" in coco
                assert len(coco["categories"]) == 3
                assert coco["categories"][0] == {"id": 1, "name": classes[0], "supercategory": "object"}
                assert len(coco["images"]) == 6
                assert all(img_entry["split"] in ("train", "val") for img_entry in coco["images"])
                assert len(coco["annotations"]) == 10
                for ann in coco["annotations"]:
                    bx, by, bw, bh = ann["bbox"]
                    assert bw > 0 and bh > 0
                    assert abs(ann["area"] - round(bw * bh, 2)) < 0.02
                    assert ann["iscrowd"] == 0
                    assert ann["segmentation"] == []
                    assert 1 <= ann["category_id"] <= 3

            print("[PASS] 4. include_coco=True generated valid COCO 1.0 annotations_coco.json with accurate bbox and area")

            # ------------------------------------------------------------------
            # Test 5: 400 error when 0 eligible images remain
            # ------------------------------------------------------------------
            resp_zero = client.post(
                f"/api/sessions/{session_id}/export",
                json={
                    "classes": classes,
                    "annotations": annotations,
                    "excluded_image_ids": [img["id"] for img in images],
                    "train_ratio": 0.8,
                    "include_empty": True,
                    "include_coco": False,
                },
            )
            assert resp_zero.status_code == 400, f"Expected 400 for 0 active images, got {resp_zero.status_code}"
            print("[PASS] 5. Empty eligible image set properly returned HTTP 400")
    finally:
        cleaned = 0
        for sid in created_session_ids:
            path = TEMP_SESSIONS_DIR / sid
            if path.exists():
                shutil.rmtree(path, ignore_errors=True)
                cleaned += 1
        print(f"[PASS] 6. Cleaned up {cleaned} temporary test session(s).")

    print("ALL PHASE 6 EXPORT CHECKS PASSED.")


if __name__ == "__main__":
    run_export_verification()
