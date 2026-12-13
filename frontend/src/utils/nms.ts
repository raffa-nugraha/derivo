/** Pure client-side bounding-box geometry, IoU, and per-class greedy NMS utilities. */

import type { DetectionBox } from '../types/derivo'

export type BBox = [number, number, number, number]

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** Calculate exact Intersection over Union (IoU) for two [x1, y1, x2, y2] pixel boxes. */
export function computeIoU(boxA: BBox, boxB: BBox): number {
  const interX1 = Math.max(boxA[0], boxB[0])
  const interY1 = Math.max(boxA[1], boxB[1])
  const interX2 = Math.min(boxA[2], boxB[2])
  const interY2 = Math.min(boxA[3], boxB[3])

  const interWidth = Math.max(0, interX2 - interX1)
  const interHeight = Math.max(0, interY2 - interY1)
  const interArea = interWidth * interHeight
  if (interArea <= 0) {
    return 0
  }

  const areaA = Math.max(0, boxA[2] - boxA[0]) * Math.max(0, boxA[3] - boxA[1])
  const areaB = Math.max(0, boxB[2] - boxB[0]) * Math.max(0, boxB[3] - boxB[1])
  const unionArea = areaA + areaB - interArea

  return unionArea > 0 ? interArea / unionArea : 0
}

/**
 * Filter AI detections by confidence threshold and greedy per-class NMS.
 * Manual boxes (source === "manual") are always preserved regardless of slider thresholds.
 */
export function filterDetections(
  boxes: DetectionBox[],
  confidenceThreshold: number,
  iouThreshold: number,
): DetectionBox[] {
  const manualBoxes: DetectionBox[] = []
  const aiCandidates: DetectionBox[] = []

  for (const box of boxes) {
    if (box.source === 'manual') {
      manualBoxes.push(box)
    } else if (box.confidence >= confidenceThreshold) {
      aiCandidates.push(box)
    }
  }

  aiCandidates.sort((a, b) => b.confidence - a.confidence)

  const keptAiBoxes: DetectionBox[] = []
  for (const candidate of aiCandidates) {
    let suppressed = false
    for (const kept of keptAiBoxes) {
      if (kept.class_id !== candidate.class_id) {
        continue
      }
      if (computeIoU(candidate.bbox, kept.bbox) > iouThreshold) {
        suppressed = true
        break
      }
    }
    if (!suppressed) {
      keptAiBoxes.push(candidate)
    }
  }

  return [...keptAiBoxes, ...manualBoxes]
}

/** Normalize [x1, y1, x2, y2] so x1 <= x2 and y1 <= y2, clamp to image bounds, and round to 2 decimals. */
export function clampBBox(bbox: BBox, imgWidth: number, imgHeight: number): BBox {
  const rawX1 = Math.min(bbox[0], bbox[2])
  const rawX2 = Math.max(bbox[0], bbox[2])
  const rawY1 = Math.min(bbox[1], bbox[3])
  const rawY2 = Math.max(bbox[1], bbox[3])

  const maxW = Math.max(0, imgWidth)
  const maxH = Math.max(0, imgHeight)

  const x1 = round2(Math.max(0, Math.min(maxW, rawX1)))
  const y1 = round2(Math.max(0, Math.min(maxH, rawY1)))
  const x2 = round2(Math.max(0, Math.min(maxW, rawX2)))
  const y2 = round2(Math.max(0, Math.min(maxH, rawY2)))

  return [x1, y1, x2, y2]
}
