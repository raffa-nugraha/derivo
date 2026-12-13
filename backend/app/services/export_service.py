"""Dataset export service generating Ultralytics YOLO and optional COCO .zip archives."""

import io
import json
import random
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import yaml
from fastapi import HTTPException

from app.schemas.export import ExportBox, ExportRequest
from app.schemas.session import ImageMetadata
from app.services import session_service

SanitizedBox = tuple[int, float, float, float, float]


def _sanitize_boxes(
    raw_boxes: list[ExportBox],
    img_width: int,
    img_height: int,
    num_classes: int,
) -> list[SanitizedBox]:
    """Clamp pixel boxes to image bounds and drop degenerate or out-of-range class entries."""
    max_w = float(img_width)
    max_h = float(img_height)
    valid: list[SanitizedBox] = []

    for box in raw_boxes:
        if box.class_id < 0 or box.class_id >= num_classes:
            continue

        raw_x1, raw_y1, raw_x2, raw_y2 = box.bbox
        x1 = max(0.0, min(max_w, min(float(raw_x1), float(raw_x2))))
        x2 = max(0.0, min(max_w, max(float(raw_x1), float(raw_x2))))
        y1 = max(0.0, min(max_h, min(float(raw_y1), float(raw_y2))))
        y2 = max(0.0, min(max_h, max(float(raw_y1), float(raw_y2))))

        if x2 <= x1 or y2 <= y1:
            continue

        valid.append((box.class_id, x1, y1, x2, y2))

    return valid


def _format_yolo_labels(boxes: list[SanitizedBox], img_width: int, img_height: int) -> str:
    """Convert pixel boxes into normalized Ultralytics YOLO label lines."""
    if not boxes:
        return ""

    w_float = float(img_width)
    h_float = float(img_height)
    lines: list[str] = []

    for class_id, x1, y1, x2, y2 in boxes:
        x_center = max(0.0, min(1.0, ((x1 + x2) / 2.0) / w_float))
        y_center = max(0.0, min(1.0, ((y1 + y2) / 2.0) / h_float))
        box_w = max(0.0, min(1.0, (x2 - x1) / w_float))
        box_h = max(0.0, min(1.0, (y2 - y1) / h_float))
        lines.append(f"{class_id} {x_center:.6f} {y_center:.6f} {box_w:.6f} {box_h:.6f}")

    return "\n".join(lines) + "\n"


def build_dataset_zip(session_id: str, request: ExportRequest) -> io.BytesIO:
    """Package filtered session images and annotations into an in-memory .zip archive."""
    session = session_service.get_session(session_id)
    session_images_dir = session_service.get_session_images_dir(session_id)

    excluded_set = set(request.excluded_image_ids)
    num_classes = len(request.classes)

    eligible_entries: list[tuple[ImageMetadata, Path, list[SanitizedBox]]] = []

    for img in session.images:
        if img.id in excluded_set:
            continue

        image_path = session_images_dir / img.filename
        if not image_path.is_file():
            continue

        raw_boxes = request.annotations.get(img.id, [])
        valid_boxes = _sanitize_boxes(raw_boxes, img.width, img.height, num_classes)

        if not request.include_empty and len(valid_boxes) == 0:
            continue

        eligible_entries.append((img, image_path, valid_boxes))

    if not eligible_entries:
        raise HTTPException(
            status_code=400,
            detail="No active images available to export with current filters.",
        )

    rng = random.Random(request.seed) if request.seed is not None else random.Random()
    rng.shuffle(eligible_entries)

    if request.train_ratio >= 0.999 or len(eligible_entries) == 1:
        train_entries = eligible_entries
        val_entries: list[tuple[ImageMetadata, Path, list[SanitizedBox]]] = []
    else:
        train_count = max(
            1,
            min(len(eligible_entries) - 1, round(len(eligible_entries) * request.train_ratio)),
        )
        train_entries = eligible_entries[:train_count]
        val_entries = eligible_entries[train_count:]

    data_yaml_payload = {
        "path": ".",
        "train": "train/images",
        "val": "val/images" if val_entries else "train/images",
        "nc": num_classes,
        "names": {idx: name for idx, name in enumerate(request.classes)},
    }
    data_yaml_text = yaml.safe_dump(data_yaml_payload, sort_keys=False, allow_unicode=True)
    classes_txt = "\n".join(request.classes) + "\n"

    zip_buffer = io.BytesIO()
    coco_images: list[dict[str, object]] = []
    coco_annotations: list[dict[str, object]] = []
    coco_image_id = 1
    coco_ann_id = 1

    with zipfile.ZipFile(zip_buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("data.yaml", data_yaml_text)
        archive.writestr("classes.txt", classes_txt)

        splits: list[tuple[str, list[tuple[ImageMetadata, Path, list[SanitizedBox]]]]] = [
            ("train", train_entries),
        ]
        if val_entries:
            splits.append(("val", val_entries))

        for split_name, entries in splits:
            for img, image_path, valid_boxes in entries:
                archive.write(image_path, arcname=f"{split_name}/images/{img.filename}")

                label_stem = Path(img.filename).stem
                label_text = _format_yolo_labels(valid_boxes, img.width, img.height)
                archive.writestr(f"{split_name}/labels/{label_stem}.txt", label_text)

                if request.include_coco:
                    coco_images.append(
                        {
                            "id": coco_image_id,
                            "file_name": f"{split_name}/images/{img.filename}",
                            "width": img.width,
                            "height": img.height,
                            "split": split_name,
                        }
                    )
                    for class_id, x1, y1, x2, y2 in valid_boxes:
                        box_w = round(x2 - x1, 2)
                        box_h = round(y2 - y1, 2)
                        area = round(box_w * box_h, 2)
                        coco_annotations.append(
                            {
                                "id": coco_ann_id,
                                "image_id": coco_image_id,
                                "category_id": class_id + 1,
                                "bbox": [round(x1, 2), round(y1, 2), box_w, box_h],
                                "area": area,
                                "iscrowd": 0,
                                "segmentation": [],
                            }
                        )
                        coco_ann_id += 1
                    coco_image_id += 1

        if request.include_coco:
            now = datetime.now(timezone.utc)
            coco_payload = {
                "info": {
                    "description": f"Derivo Dataset Export ({session.session_name})",
                    "version": "1.0",
                    "year": now.year,
                    "contributor": "Derivo",
                    "date_created": now.isoformat(),
                },
                "licenses": [],
                "categories": [
                    {
                        "id": idx + 1,
                        "name": cls_name,
                        "supercategory": "object",
                    }
                    for idx, cls_name in enumerate(request.classes)
                ],
                "images": coco_images,
                "annotations": coco_annotations,
            }
            archive.writestr(
                "annotations_coco.json",
                json.dumps(coco_payload, indent=2),
            )

    zip_buffer.seek(0)
    return zip_buffer
