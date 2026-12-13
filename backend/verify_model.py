"""Verify YOLOv8s-Worldv2 model loading, text encoding, and dummy inference."""

import os
import time
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
WEIGHTS_DIR = BACKEND_DIR / "weights"
WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("YOLO_CONFIG_DIR", str(WEIGHTS_DIR / ".ultralytics"))

import numpy as np  # noqa: E402
import torch  # noqa: E402
from ultralytics import YOLOWorld, settings  # noqa: E402

MODEL_NAME = "yolov8s-worldv2.pt"
TEST_CLASSES = ["hard hat", "safety vest", "person"]


def main() -> None:
    """Load YOLOv8s-Worldv2, set open-vocabulary classes, and run dummy inference."""
    settings.update({"weights_dir": str(WEIGHTS_DIR)})

    weights_path = BACKEND_DIR / MODEL_NAME
    weights_existed = weights_path.exists()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Target weights path: {weights_path}")
    print(f"Weights cached before run: {weights_existed}")
    print(f"Selected device: {device}")

    model = YOLOWorld(str(weights_path))
    model.set_classes(TEST_CLASSES)

    dummy_image = np.zeros((640, 640, 3), dtype=np.uint8)
    start_time = time.perf_counter()
    results = model.predict(source=dummy_image, device=device, verbose=False)
    elapsed_sec = time.perf_counter() - start_time

    active_device = str(model.device)
    detection_count = len(results[0].boxes) if results and results[0].boxes is not None else 0

    print("SUCCESS: YOLOv8s-Worldv2 loaded and verified.")
    print(f"Active device: {active_device}")
    print(f"Inference duration: {elapsed_sec:.4f}s ({elapsed_sec * 1000:.2f} ms)")
    print(f"Dummy detections: {detection_count}")


if __name__ == "__main__":
    main()
