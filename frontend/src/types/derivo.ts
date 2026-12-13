/** Shared domain types matching Derivo's FastAPI Phase 3 schemas. */

export type WorkflowStep = 'setup' | 'studio' | 'export'

export type InferenceResolution = 640 | 1280

export type SampleName = 'ppe' | 'waste'

export type SourceType = 'images' | 'video' | 'sample'

export interface HealthResponse {
  status: string
  app: string
  model: string
  model_loaded: boolean
  device: string
}

export interface SampleDatasetInfo {
  name: SampleName
  title: string
  subtitle: string
  image_count: number
  default_classes: string[]
}

export interface ImageMetadata {
  id: string
  filename: string
  width: number
  height: number
  url: string
  size_bytes: number
}

export interface SessionResponse {
  session_id: string
  session_name: string
  source_type: SourceType
  images: ImageMetadata[]
  default_classes?: string[] | null
}

export interface DetectionBox {
  id: string
  class_id: number
  class_name: string
  bbox: [number, number, number, number]
  confidence: number
  source: 'ai' | 'manual'
}

export interface AutoLabelResponse {
  session_id: string
  classes: string[]
  imgsz: InferenceResolution
  inference_time_ms: number
  annotations: Record<string, DetectionBox[]>
}

export type StagedDataSource =
  | { kind: 'images'; files: File[] }
  | { kind: 'video'; file: File; intervalSec: number; maxFrames: number }
  | { kind: 'sample'; sampleName: SampleName; title: string; imageCount: number }

export interface ExportBox {
  class_id: number
  class_name: string
  bbox: [number, number, number, number]
  confidence: number
  source: 'ai' | 'manual'
}

export interface ExportRequest {
  classes: string[]
  annotations: Record<string, ExportBox[]>
  excluded_image_ids: string[]
  train_ratio: number
  include_empty: boolean
  include_coco: boolean
  seed?: number | null
}
