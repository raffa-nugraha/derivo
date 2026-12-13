"""Thread-safe singleton service wrapping YOLOv8s-Worldv2 open-vocabulary inference."""

import os
import threading
import time
from pathlib import Path
from uuid import uuid4

from app.config import MODEL_PATH, WEIGHTS_DIR
from app.schemas.inference import DetectionBox
from app.schemas.session import ImageMetadata

# Ensure Ultralytics stores settings and CLIP weights inside backend/weights/
WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("YOLO_CONFIG_DIR", str(WEIGHTS_DIR / ".ultralytics"))

import torch  # noqa: E402
from ultralytics import YOLOWorld, settings  # noqa: E402

INFERENCE_CONF_THRESHOLD: float = 0.05
INFERENCE_IOU_THRESHOLD: float = 0.85


class YoloWorldService:
    """Thread-safe singleton manager for YOLOv8s-Worldv2 inference."""

    def __init__(self) -> None:
        self._model: YOLOWorld | None = None
        self._device: str = "cpu"
        self._lock = threading.Lock()

    @property
    def is_loaded(self) -> bool:
        """Return True if the YOLO-World model is initialized in memory."""
        return self._model is not None

    @property
    def device(self) -> str:
        """Return the active inference device ('cuda' or 'cpu')."""
        return self._device

    def load_model(self) -> None:
        """Load YOLOv8s-Worldv2 weights once during application startup."""
        with self._lock:
            if self._model is not None:
                return

            WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
            settings.update({"weights_dir": str(WEIGHTS_DIR)})

            self._device = "cuda" if torch.cuda.is_available() else "cpu"
            self._model = YOLOWorld(str(MODEL_PATH))

    def predict_session_images(
        self,
        images: list[ImageMetadata],
        session_images_dir: Path,
        classes: list[str],
        imgsz: int = 640,
    ) -> tuple[dict[str, list[DetectionBox]], float]:
        """Run thread-safe open-vocabulary detection across all images in a session.

        Returns a tuple of (annotations_by_image_id, total_inference_time_ms).
        """
        if self._model is None:
            raise RuntimeError("YOLO-World model has not been loaded.")

        annotations: dict[str, list[DetectionBox]] = {}

        with self._lock:
            start_time = time.perf_counter()
            self._model.set_classes(classes)

            for image in images:
                image_path = session_images_dir / image.filename
                if not image_path.is_file():
                    annotations[image.id] = []
                    continue

                results = self._model.predict(
                    source=str(image_path),
                    conf=INFERENCE_CONF_THRESHOLD,
                    iou=INFERENCE_IOU_THRESHOLD,
                    imgsz=imgsz,
                    device=self._device,
                    verbose=False,
                )

                boxes_list: list[DetectionBox] = []
                if results and results[0].boxes is not None and len(results[0].boxes) > 0:
                    boxes_tensor = results[0].boxes
                    xyxy_coords = boxes_tensor.xyxy.cpu().tolist()
                    class_indices = boxes_tensor.cls.cpu().tolist()
                    confidences = boxes_tensor.conf.cpu().tolist()

                    max_w = float(image.width)
                    max_h = float(image.height)

                    for coords, cls_raw, conf_raw in zip(
                        xyxy_coords, class_indices, confidences
                    ):
                        class_id = int(cls_raw)
                        if class_id < 0 or class_id >= len(classes):
                            continue

                        x1 = round(max(0.0, min(max_w, float(coords[0]))), 2)
                        y1 = round(max(0.0, min(max_h, float(coords[1]))), 2)
                        x2 = round(max(0.0, min(max_w, float(coords[2]))), 2)
                        y2 = round(max(0.0, min(max_h, float(coords[3]))), 2)

                        if x2 <= x1 or y2 <= y1:
                            continue

                        confidence = round(max(0.0, min(1.0, float(conf_raw))), 4)
                        boxes_list.append(
                            DetectionBox(
                                id=str(uuid4()),
                                class_id=class_id,
                                class_name=classes[class_id],
                                bbox=[x1, y1, x2, y2],
                                confidence=confidence,
                                source="ai",
                            )
                        )

                annotations[image.id] = boxes_list

            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

        return annotations, elapsed_ms


yolo_service = YoloWorldService()
