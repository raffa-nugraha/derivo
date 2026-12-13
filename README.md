# Derivo

**Zero-Shot Image Auto-Annotation & YOLO Dataset Generator**

![React](https://img.shields.io/badge/React-19-09090B?style=flat-square&logo=react&logoColor=60A5FA)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-09090B?style=flat-square&logo=typescript&logoColor=60A5FA)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-09090B?style=flat-square&logo=tailwindcss&logoColor=2DD4BF)
![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.10+-09090B?style=flat-square&logo=fastapi&logoColor=2DD4BF)
![Ultralytics YOLOv8-World](https://img.shields.io/badge/Ultralytics-YOLOv8s--Worldv2-09090B?style=flat-square&logo=yolo&logoColor=FACC15)
![Konva](https://img.shields.io/badge/Canvas-react--konva-09090B?style=flat-square&logoColor=FACC15)

---

## Product Demo

> 30-second walkthrough of the end-to-end workflow: zero-shot prompt setup, real-time client-side confidence filtering, manual bounding-box editing, class analytics, and Ultralytics-ready YOLO/COCO `.zip` export. *(Turn on sound for UI SFX.)*

https://github.com/user-attachments/assets/15d846b6-1beb-4313-b05a-e5af3f20665a

---

## Overview

Building custom object detection models typically hits two immediate bottlenecks:
1. **Manual annotation overhead** — hand-drawing thousands of bounding boxes before training even a baseline detector.
2. **Closed-vocabulary limits** — standard COCO-pretrained detectors are locked to 80 fixed categories and cannot pre-label domain-specific objects such as `hard hat`, `safety vest`, `plastic bottle`, or `cardboard box`.

**Derivo** eliminates cold-start labeling friction by combining **open-vocabulary zero-shot detection (`YOLOv8s-Worldv2`)** with a **60 FPS Human-in-the-Loop canvas studio** built in a crisp Tech Neo-Brutalism interface. Upload raw images or `.mp4` videos, type arbitrary English class prompts, refine predictions interactively with instant client-side Confidence & IoU/NMS filtering, inspect dataset balance in real time, and export a training-ready **Ultralytics YOLOv8 `.zip`** archive (plus optional **COCO 1.0 JSON**) in one click.

---

## Screenshots

> Drop local captures into `docs/screenshots/` to populate these previews.

### 01 — Workspace Setup View
![Derivo Workspace Setup View](docs/screenshots/01-setup.png)

### 02 — Interactive Annotation Studio & Analytics
![Derivo Interactive Annotation Studio](docs/screenshots/02-studio.png)

### 03 — Export Dataset Modal
![Derivo Export Dataset Modal](docs/screenshots/03-export.png)

---

## Core Features

- **Multi-Source Data Ingestion**
  - **Batch Image Upload**: Drag-and-drop `.jpg`, `.jpeg`, `.png`, and `.webp` files (up to 100 images / 200 MB per session) with automatic Pillow `ImageOps.exif_transpose()` orientation normalization so browser rendering, Konva coordinates, and YOLO inference always match.
  - **MP4 Video Frame Extraction**: Upload `.mp4` videos and extract keyframes by configurable **Frame Interval (sec)** and **Max Frames** (1–100) via OpenCV, with automatic temporary video cleanup.
  - **1-Click Sample Datasets**: Preloaded royalty-free sample sets for **Industrial PPE** (`hard hat`, `safety vest`, `person`) and **Waste Sorting** (`plastic bottle`, `cardboard box`, `aluminum can`).
- **Zero-Shot Auto-Labeling Engine**
  - Thread-safe `YOLOv8s-Worldv2` singleton preloaded during FastAPI startup lifespan.
  - Open-vocabulary text prompts (up to 50 custom classes) with selectable **640px (Fast)** and **1280px (High Detail)** inference resolutions.
  - Supports **Re-run AI** mid-session with updated prompts while preserving human-verified manual boxes.
- **Level 2 60 FPS Interactive Canvas Studio (`react-konva`)**
  - Draw new boxes, select, drag, and resize with an 8-anchor Konva `Transformer`, cursor-centered wheel zoom (`0.2x`–`8x`), Space+drag / middle-mouse panning, and one-click fit-to-screen reset.
  - **Instant Client-Side Filtering**: Real-time **Confidence Threshold** and greedy per-class **IoU / NMS Threshold** sliders without round-tripping to the backend.
  - **Human-in-the-Loop Manual Protection**: Drawing, moving, resizing, or reassigning any box promotes `source` to `"manual"` so human corrections are never hidden by AI filter sliders.
  - **30-Step Undo / Redo History**, filmstrip navigation with filtered box-count badges, and per-image **Exclude from Export** toggles.
- **Live Dataset Analytics & 1-Click Export**
  - **Recharts Analytics Tab**: Live KPIs (`Active Images`, `Total Boxes`, `Background`, `Excluded`), AI vs. Manual edit proportion bar, per-class bar chart, and automated **Class Balance Check** flagging unlabeled classes or >3× imbalance.
  - **Ultralytics-Validated Export (`.zip`)**: Configurable Train/Val split (`50%`–`100%`), background empty-`.txt` toggle, live archive tree preview, estimated archive size, `data.yaml`, `classes.txt`, and optional `annotations_coco.json` (COCO 1.0).

---

## Tech Stack & Architecture

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, `konva` & `react-konva`, Recharts, Lucide React |
| **Backend** | FastAPI, Uvicorn, Pydantic v2, Pillow, OpenCV (`opencv-python-headless`), PyYAML |
| **AI / Vision Engine** | Ultralytics `YOLOv8s-Worldv2` + CLIP text encoder (`torch`, `torchvision`) |

### End-to-End Coordinate & Filtering Pipeline

1. **High-Recall Server Inference (`conf=0.05`, `iou=0.85`)**: The backend runs a single thread-safe pass over session images and returns raw pixel-space `[x1, y1, x2, y2]` bounding boxes clamped to each EXIF-normalized image's dimensions.
2. **Instant Client-Side Filtering & Editing**: The browser executes `filterDetections()` (confidence threshold + greedy per-class NMS on `source === "ai"` boxes while always keeping `source === "manual"` edits) so dragging sliders updates the canvas, filmstrip badges, analytics charts, and export counts at 60 FPS with zero extra inference calls.
3. **Pixel-to-Normalized YOLO Conversion on Export**: On `POST /api/sessions/{session_id}/export`, the backend clamps submitted filtered pixel boxes, converts each valid box to normalized 6-decimal YOLO format (`class_id x_center y_center width height`), generates a valid `data.yaml` (validated via Ultralytics `check_det_dataset`), and streams an in-memory `.zip` archive directly to the browser.

---

## Keyboard Shortcuts

All studio shortcuts automatically ignore keystrokes while focus is inside text inputs, textareas, or select dropdowns.

| Shortcut | Action |
| :--- | :--- |
| `V` | Switch to **Select / Edit Mode** |
| `B` | Switch to **Draw Box Mode** |
| `1` – `9` | Reassign selected box's class (promoting to `MANUAL`), or set active drawing class when no box is selected |
| `A` / `ArrowLeft` | Navigate to **Previous Image** |
| `D` / `ArrowRight` | Navigate to **Next Image** |
| `Del` / `Backspace` | **Delete** currently selected bounding box |
| `Ctrl+Z` / `Cmd+Z` | **Undo** last annotation edit (up to 30 steps) |
| `Ctrl+Y` / `Ctrl+Shift+Z` / `Cmd+Shift+Z` | **Redo** undone annotation edit |
| `Space + Drag` / Middle-Click Drag | **Pan** canvas viewport |
| `Mouse Wheel` | **Zoom** in/out centered on cursor (`20%`–`800%`) |
| `Esc` | **Deselect** active bounding box (or close Export Modal) |

---

## API Reference

All backend endpoints are exposed under `/api` (proxied from Vite's dev server at `http://localhost:5173/api` to `http://127.0.0.1:8000/api`).

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Returns API status, model identifier (`yolov8s-worldv2.pt`), `model_loaded` flag, and active device (`cpu`/`cuda`). |
| `GET` | `/api/samples` | Lists bundled sample datasets (`ppe`, `waste`) with live on-disk image counts and `default_classes`. |
| `POST` | `/api/sessions/upload-images` | Ingests multipart image files (`files`), normalizes EXIF orientation, and returns `SessionResponse`. |
| `POST` | `/api/sessions/upload-video` | Extracts keyframes from an `.mp4` (`file`, `interval_sec`, `max_frames`) via OpenCV and cleans up the temp video. |
| `POST` | `/api/sessions/load-sample` | Copies a bundled sample dataset (`{"sample_name": "ppe" \| "waste"}`) into an isolated session. |
| `GET` | `/api/sessions/{session_id}` | Retrieves saved session metadata (`SessionResponse`) with path-traversal protection. |
| `POST` | `/api/sessions/{session_id}/auto-label` | Runs thread-safe `YOLOv8s-Worldv2` detection (`classes`, `imgsz`: `640` or `1280`) returning `AutoLabelResponse`. |
| `POST` | `/api/sessions/{session_id}/export` | Streams an in-memory `derivo_dataset_export.zip` containing YOLO labels, `data.yaml`, `classes.txt`, and optional COCO JSON. |

Session images are served cleanly via FastAPI `StaticFiles` at `/api/session-files/{session_id}/images/{filename}`. Temporary sessions older than 24 hours are automatically pruned on server startup.

---

## Export Archive Structure

```text
derivo_dataset_export.zip
├── data.yaml                # Ultralytics YOLOv8 dataset config (path, train, val, nc, names)
├── classes.txt              # One class label per line
├── annotations_coco.json    # Optional COCO 1.0 JSON (when "Also include COCO JSON format" is enabled)
├── train/
│   ├── images/
│   │   └── 001_worker.jpg
│   └── labels/
│       └── 001_worker.txt   # Normalized "class_id x_center y_center width height" (or empty .txt)
└── val/                     # Omitted when train_ratio is 100% (data.yaml sets val: train/images)
    ├── images/
    │   └── 006_worker.jpg
    └── labels/
        └── 006_worker.txt
```

---

## Quick Start (Local Development)

### Prerequisites
- **Python 3.10+** (with `git` on `PATH` for first-run Ultralytics CLIP text encoder setup)
- **Node.js 18+** & **npm**

### 1. Backend Setup (FastAPI + YOLOv8s-Worldv2)

**Windows (PowerShell):**
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python verify_model.py
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python verify_model.py
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

> **Optional GPU Acceleration (CUDA):** Default PyPI `torch` on Windows installs the CPU wheel. On machines with an NVIDIA GPU, install a CUDA-enabled PyTorch wheel inside the virtual environment (see [pytorch.org/get-started/locally](https://pytorch.org/get-started/locally/)) to switch `YoloWorldService` automatically from `cpu` to `cuda`.

### 2. Frontend Setup (React + Vite)

Open a second terminal at the repository root:

```bash
cd frontend
npm install
npm run dev
```

Visit **http://localhost:5173** in your browser. Confirm the top-right status pill turns Mint Teal (`MODEL: YOLOv8s-Worldv2`).

### 3. Running Verification Tests

**Backend API, Export & Ultralytics Validation Suites** (from `backend/` with `venv` activated):
```bash
python test_phase3_api.py
python test_phase6_export.py
python test_phase7_e2e_ultralytics.py
```

**Frontend Type-Check, Lint & Production Build** (from `frontend/`):
```bash
npx tsc --noEmit
npm run lint
npm run build
```
