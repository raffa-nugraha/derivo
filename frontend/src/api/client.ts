/** Typed HTTP client communicating with the FastAPI backend via Vite's /api proxy. */

import type {
  AutoLabelResponse,
  ExportRequest,
  HealthResponse,
  InferenceResolution,
  SampleDatasetInfo,
  SampleName,
  SessionResponse,
} from '../types/derivo'

interface RawSampleDatasetInfo {
  name?: SampleName
  sample_name?: SampleName
  title: string
  subtitle?: string
  image_count: number
  default_classes: string[]
}

const SAMPLE_SUBTITLE_SUFFIX: Record<SampleName, string> = {
  ppe: 'construction site images',
  waste: 'recycling conveyor images',
}

/** Extract a human-readable English error message from FastAPI JSON or text responses. */
async function extractApiError(response: Response): Promise<string> {
  const fallback = `Request failed with status ${response.status}`
  try {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      const data: unknown = await response.json()
      if (data && typeof data === 'object' && 'detail' in data) {
        const detail = (data as { detail: unknown }).detail
        if (typeof detail === 'string' && detail.trim()) {
          return detail
        }
        if (Array.isArray(detail) && detail.length > 0) {
          const messages = detail
            .map((entry) => {
              if (entry && typeof entry === 'object' && 'msg' in entry) {
                return String((entry as { msg: unknown }).msg)
              }
              return String(entry)
            })
            .filter(Boolean)
          if (messages.length > 0) {
            return messages.join('; ')
          }
        }
      }
    } else {
      const text = (await response.text()).trim()
      if (text) {
        return text
      }
    }
  } catch {
    // Fall back to HTTP status string if body cannot be parsed.
  }
  return fallback
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(input, init)
  } catch {
    throw new Error('Unable to reach the Derivo backend. Verify FastAPI is running on port 8000.')
  }

  if (!response.ok) {
    throw new Error(await extractApiError(response))
  }

  return (await response.json()) as T
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
}

export async function getSamples(signal?: AbortSignal): Promise<SampleDatasetInfo[]> {
  const rawList = await requestJson<RawSampleDatasetInfo[]>('/api/samples', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })

  return rawList.map((item) => {
    const resolvedName: SampleName = item.name ?? item.sample_name ?? 'ppe'
    const count = item.image_count
    const unitLabel = SAMPLE_SUBTITLE_SUFFIX[resolvedName] ?? 'sample images'
    return {
      name: resolvedName,
      title: item.title,
      subtitle: item.subtitle ?? `${count} ${unitLabel}`,
      image_count: count,
      default_classes: item.default_classes,
    }
  })
}

export async function uploadImages(files: File[]): Promise<SessionResponse> {
  const formData = new FormData()
  for (const file of files) {
    formData.append('files', file)
  }

  return requestJson<SessionResponse>('/api/sessions/upload-images', {
    method: 'POST',
    body: formData,
  })
}

export async function uploadVideo(
  file: File,
  intervalSec: number,
  maxFrames: number,
): Promise<SessionResponse> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('interval_sec', String(intervalSec))
  formData.append('max_frames', String(maxFrames))

  return requestJson<SessionResponse>('/api/sessions/upload-video', {
    method: 'POST',
    body: formData,
  })
}

export async function loadSample(sampleName: SampleName): Promise<SessionResponse> {
  return requestJson<SessionResponse>('/api/sessions/load-sample', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sample_name: sampleName }),
  })
}

export async function runAutoLabel(
  sessionId: string,
  classes: string[],
  imgsz: InferenceResolution,
): Promise<AutoLabelResponse> {
  return requestJson<AutoLabelResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/auto-label`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ classes, imgsz }),
  })
}

export async function exportDataset(
  sessionId: string,
  payload: ExportRequest,
): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/zip, application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch {
    throw new Error('Unable to reach the Derivo backend. Verify FastAPI is running on port 8000.')
  }

  if (!response.ok) {
    throw new Error(await extractApiError(response))
  }

  return response.blob()
}
