import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CloudUpload,
  Film,
  Image as ImageIcon,
  Info,
  Plus,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import { getSamples } from '../api/client'
import type {
  InferenceResolution,
  SampleDatasetInfo,
  SampleName,
  StagedDataSource,
} from '../types/derivo'
import { getClassColor } from '../utils/colors'

const MAX_IMAGES = 100
const MAX_TOTAL_BYTES = 200 * 1024 * 1024
const MAX_CLASSES = 50
const MAX_PREVIEW_THUMBS = 8
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp'])

const FALLBACK_SAMPLES: SampleDatasetInfo[] = [
  {
    name: 'ppe',
    title: 'Industrial PPE',
    subtitle: '6 construction site images',
    image_count: 6,
    default_classes: ['hard hat', 'safety vest', 'person'],
  },
  {
    name: 'waste',
    title: 'Waste Sorting',
    subtitle: '6 recycling conveyor images',
    image_count: 6,
    default_classes: ['plastic bottle', 'cardboard box', 'aluminum can'],
  },
]

interface SetupViewProps {
  isBackendReady: boolean
  isProcessing: boolean
  classes: string[]
  resolution: InferenceResolution
  pipelineError: string | null
  onClassesChange: (nextClasses: string[]) => void
  onResolutionChange: (nextResolution: InferenceResolution) => void
  onDismissPipelineError: () => void
  onRunAutoLabeling: (source: StagedDataSource) => void
}

function getFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.')
  return dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : ''
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

export default function SetupView({
  isBackendReady,
  isProcessing,
  classes,
  resolution,
  pipelineError,
  onClassesChange,
  onResolutionChange,
  onDismissPipelineError,
  onRunAutoLabeling,
}: SetupViewProps) {
  const [dataTab, setDataTab] = useState<'images' | 'video'>('images')
  const [samples, setSamples] = useState<SampleDatasetInfo[]>(FALLBACK_SAMPLES)
  const [selectedImages, setSelectedImages] = useState<File[]>([])
  const [selectedVideo, setSelectedVideo] = useState<File | null>(null)
  const [intervalSec, setIntervalSec] = useState<number>(1.0)
  const [maxFrames, setMaxFrames] = useState<number>(100)
  const [selectedSample, setSelectedSample] = useState<SampleName | null>(null)
  const [classInput, setClassInput] = useState<string>('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [isDraggingImages, setIsDraggingImages] = useState<boolean>(false)
  const [isDraggingVideo, setIsDraggingVideo] = useState<boolean>(false)

  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  const classInputRef = useRef<HTMLInputElement | null>(null)

  // Fetch actual bundled sample counts from backend on mount
  useEffect(() => {
    const controller = new AbortController()
    void getSamples(controller.signal)
      .then((fetched) => {
        if (fetched.length > 0) {
          setSamples(fetched)
        }
      })
      .catch(() => {
        // Retain clean fallback metadata if backend is temporarily offline.
      })
    return () => controller.abort()
  }, [])

  // Derive and revoke object URLs for up to 8 local image thumbnails
  const previewFiles = useMemo(
    () => selectedImages.slice(0, MAX_PREVIEW_THUMBS),
    [selectedImages],
  )
  const previewUrls = useMemo(
    () => previewFiles.map((file) => URL.createObjectURL(file)),
    [previewFiles],
  )

  useEffect(() => {
    return () => {
      for (const url of previewUrls) {
        URL.revokeObjectURL(url)
      }
    }
  }, [previewUrls])

  const totalImagesBytes = useMemo(
    () => selectedImages.reduce((sum, file) => sum + file.size, 0),
    [selectedImages],
  )

  const activeSampleInfo = useMemo(
    () => samples.find((item) => item.name === selectedSample) ?? null,
    [samples, selectedSample],
  )

  // Determine the currently active data source that will be submitted
  const stagedSource: StagedDataSource | null = useMemo(() => {
    if (selectedSample && activeSampleInfo) {
      return {
        kind: 'sample',
        sampleName: selectedSample,
        title: activeSampleInfo.title,
        imageCount: activeSampleInfo.image_count,
      }
    }
    if (dataTab === 'images' && selectedImages.length > 0) {
      return { kind: 'images', files: selectedImages }
    }
    if (dataTab === 'video' && selectedVideo) {
      return {
        kind: 'video',
        file: selectedVideo,
        intervalSec: Math.max(0.1, Number.isFinite(intervalSec) ? intervalSec : 1.0),
        maxFrames: Math.min(100, Math.max(1, Math.round(Number.isFinite(maxFrames) ? maxFrames : 100))),
      }
    }
    // Also allow running if user staged files on the non-visible tab
    if (selectedImages.length > 0) {
      return { kind: 'images', files: selectedImages }
    }
    if (selectedVideo) {
      return {
        kind: 'video',
        file: selectedVideo,
        intervalSec: Math.max(0.1, Number.isFinite(intervalSec) ? intervalSec : 1.0),
        maxFrames: Math.min(100, Math.max(1, Math.round(Number.isFinite(maxFrames) ? maxFrames : 100))),
      }
    }
    return null
  }, [activeSampleInfo, dataTab, intervalSec, maxFrames, selectedImages, selectedSample, selectedVideo])

  const handleStageImages = (incomingList: FileList | File[], append: boolean) => {
    const incoming = Array.from(incomingList)
    if (incoming.length === 0) return

    const invalidFile = incoming.find(
      (file) => !ALLOWED_IMAGE_EXTENSIONS.has(getFileExtension(file.name)),
    )
    if (invalidFile) {
      setValidationError(
        `Unsupported file "${invalidFile.name}". Only JPG, JPEG, PNG, and WEBP images are allowed.`,
      )
      return
    }

    const combined = append ? [...selectedImages, ...incoming] : incoming
    if (combined.length > MAX_IMAGES) {
      setValidationError(
        `Too many images selected (${combined.length}). Maximum allowed is ${MAX_IMAGES} images per session.`,
      )
      return
    }

    const combinedBytes = combined.reduce((sum, file) => sum + file.size, 0)
    if (combinedBytes > MAX_TOTAL_BYTES) {
      setValidationError(
        `Total image size (${formatBytes(combinedBytes)}) exceeds the 200 MB session limit.`,
      )
      return
    }

    setValidationError(null)
    onDismissPipelineError()
    setSelectedSample(null)
    setSelectedVideo(null)
    setSelectedImages(combined)
    setDataTab('images')
  }

  const handleStageVideo = (incomingList: FileList | File[]) => {
    const file = incomingList[0]
    if (!file) return

    if (getFileExtension(file.name) !== '.mp4') {
      setValidationError(
        `Unsupported video format "${file.name}". Please select an .mp4 video file.`,
      )
      return
    }

    if (file.size > MAX_TOTAL_BYTES) {
      setValidationError(
        `Video file "${file.name}" (${formatBytes(file.size)}) exceeds the 200 MB upload limit.`,
      )
      return
    }

    setValidationError(null)
    onDismissPipelineError()
    setSelectedSample(null)
    setSelectedImages([])
    setSelectedVideo(file)
    setDataTab('video')
  }

  const handleSelectSample = (sample: SampleDatasetInfo) => {
    setValidationError(null)
    onDismissPipelineError()
    setSelectedImages([])
    setSelectedVideo(null)
    setSelectedSample(sample.name)
    onClassesChange([...sample.default_classes])
  }

  const addClassesFromRaw = (rawText: string) => {
    const parts = rawText
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)

    if (parts.length === 0) return

    const existingLower = new Set(classes.map((item) => item.toLowerCase()))
    const next = [...classes]
    let hitLimit = false

    for (const part of parts) {
      if (next.length >= MAX_CLASSES) {
        hitLimit = true
        break
      }
      const lower = part.toLowerCase()
      if (!existingLower.has(lower)) {
        existingLower.add(lower)
        next.push(part)
      }
    }

    if (hitLimit) {
      setValidationError(`A maximum of ${MAX_CLASSES} target classes is allowed per session.`)
    } else if (validationError) {
      setValidationError(null)
    }

    onClassesChange(next)
  }

  const handleClassKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      if (classInput.trim()) {
        addClassesFromRaw(classInput)
        setClassInput('')
      }
    } else if (event.key === 'Backspace' && classInput === '' && classes.length > 0) {
      event.preventDefault()
      onClassesChange(classes.slice(0, -1))
    }
  }

  const handleRemoveClass = (indexToRemove: number) => {
    onClassesChange(classes.filter((_, idx) => idx !== indexToRemove))
  }

  const disabledReason = useMemo(() => {
    if (!isBackendReady) {
      return 'Backend is offline or loading the model. Start FastAPI on port 8000.'
    }
    if (!stagedSource) {
      return 'Upload images, choose an .mp4 video, or pick a 1-click sample dataset first.'
    }
    if (classes.length === 0) {
      return 'Add at least one target class in Step 02.'
    }
    return null
  }, [classes.length, isBackendReady, stagedSource])

  const isRunDisabled = Boolean(disabledReason) || isProcessing

  const displayedError = pipelineError ?? validationError

  return (
    <main className="flex-1 w-full max-w-[980px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-8">
      {/* Dismissible Error Alert Banner */}
      {displayedError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 px-4 py-3 rounded-[6px] bg-accent-coral border-2 border-outline shadow-[3px_3px_0px_#09090B] text-on-accent-coral"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[12px] font-bold uppercase tracking-[0.04em]">
                ACTION REQUIRED
              </span>
              <p className="font-body text-[14px] font-medium leading-5">{displayedError}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => {
              setValidationError(null)
              onDismissPipelineError()
            }}
            className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] bg-surface-container border-2 border-outline hover:bg-primary transition-colors duration-120 ease-out shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4 text-on-surface" />
          </button>
        </div>
      ) : null}

      {/* Card 1 — 01 / SELECT DATA SOURCE */}
      <article className="w-full bg-surface-container border-2 border-outline rounded-[6px] shadow-[4px_4px_0px_#09090B] overflow-hidden flex flex-col">
        <header className="px-6 py-3 border-b-2 border-outline bg-surface-container flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-mono text-[13px] font-bold leading-[18px] tracking-[0.04em] text-on-surface uppercase">
            01 / SELECT DATA SOURCE
          </h1>
          {stagedSource ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-mint border-[1.5px] border-outline font-mono text-[11px] font-bold uppercase text-on-accent-mint">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              SOURCE READY
            </span>
          ) : (
            <span className="font-mono text-[11px] font-medium uppercase text-on-surface-muted">
              NO SOURCE SELECTED
            </span>
          )}
        </header>

        <div className="p-6 flex flex-col gap-4">
          {/* Active 1-Click Sample Banner */}
          {activeSampleInfo ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[6px] bg-surface-container-high border-2 border-outline">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-3 h-3 rounded-full border-[1.5px] border-outline shrink-0 ${
                    activeSampleInfo.name === 'ppe' ? 'bg-accent-sky' : 'bg-accent-mint'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono text-[12px] font-bold uppercase text-on-surface">
                  ACTIVE SOURCE: Sample — {activeSampleInfo.title} ({activeSampleInfo.image_count}{' '}
                  images)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSample(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-surface-container border-2 border-outline font-mono text-[11px] font-bold uppercase text-on-surface hover:bg-accent-coral transition-colors duration-120 ease-out cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Clear Sample
              </button>
            </div>
          ) : null}

          {/* Connected Segmented Tab Bar */}
          <div
            role="tablist"
            aria-label="Data source mode"
            className="grid grid-cols-2 rounded-[6px] border-2 border-outline overflow-hidden"
          >
            <button
              role="tab"
              type="button"
              aria-selected={dataTab === 'images'}
              onClick={() => setDataTab('images')}
              className={`inline-flex items-center justify-center gap-2 px-4 py-3 border-r-2 border-outline font-label text-[14px] font-bold leading-5 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink cursor-pointer ${
                dataTab === 'images'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
              }`}
            >
              <ImageIcon className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Upload Images</span>
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={dataTab === 'video'}
              onClick={() => setDataTab('video')}
              className={`inline-flex items-center justify-center gap-2 px-4 py-3 font-label text-[14px] font-bold leading-5 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink cursor-pointer ${
                dataTab === 'video'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
              }`}
            >
              <Film className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Extract from Video (.mp4)</span>
            </button>
          </div>

          {/* Tab 1 Panel: Upload Images */}
          {dataTab === 'images' ? (
            <div role="tabpanel" className="flex flex-col gap-3">
              <input
                ref={imageInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(event) => {
                  if (event.target.files) {
                    handleStageImages(event.target.files, selectedImages.length > 0)
                  }
                  event.target.value = ''
                }}
              />

              {selectedImages.length === 0 ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => imageInputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      imageInputRef.current?.click()
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setIsDraggingImages(true)
                  }}
                  onDragLeave={() => setIsDraggingImages(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setIsDraggingImages(false)
                    if (event.dataTransfer.files) {
                      handleStageImages(event.dataTransfer.files, false)
                    }
                  }}
                  className={`w-full min-h-[192px] rounded-[6px] border-2 border-dashed border-outline transition-colors duration-120 ease-out flex flex-col items-center justify-center text-center px-6 py-8 gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                    isDraggingImages
                      ? 'bg-primary/25'
                      : 'bg-surface hover:bg-surface-container-high'
                  }`}
                >
                  <div className="w-12 h-12 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] flex items-center justify-center text-on-surface">
                    <CloudUpload className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <p className="font-title text-[16px] font-bold leading-6 tracking-[-0.01em] text-on-surface">
                      Drag &amp; drop images here, or click to browse
                    </p>
                    <p className="font-mono text-[12px] font-medium leading-4 tracking-[0.02em] text-on-surface-variant tabular-nums uppercase">
                      JPG, JPEG, PNG, WEBP • MAX 100 IMAGES / 200 MB PER SESSION
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(event) => {
                    event.preventDefault()
                    setIsDraggingImages(true)
                  }}
                  onDragLeave={() => setIsDraggingImages(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setIsDraggingImages(false)
                    if (event.dataTransfer.files) {
                      handleStageImages(event.dataTransfer.files, true)
                    }
                  }}
                  className={`w-full rounded-[6px] border-2 border-outline p-4 flex flex-col gap-4 transition-colors duration-120 ease-out ${
                    isDraggingImages ? 'bg-primary/20' : 'bg-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-[4px] bg-accent-sky border-2 border-outline text-on-accent-sky">
                        <ImageIcon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="flex flex-col">
                        <span className="font-mono text-[13px] font-bold uppercase text-on-surface tabular-nums">
                          {selectedImages.length}{' '}
                          {selectedImages.length === 1 ? 'IMAGE' : 'IMAGES'} SELECTED •{' '}
                          {formatBytes(totalImagesBytes)}
                        </span>
                        <span className="font-body text-[12px] text-on-surface-variant">
                          Drop more files here or use the controls to adjust your batch.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] font-label text-[13px] font-bold text-on-surface hover:bg-primary transition-colors duration-120 ease-out cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add More
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedImages([])
                          setValidationError(null)
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] font-label text-[13px] font-bold text-on-surface hover:bg-accent-coral transition-colors duration-120 ease-out cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Clear
                      </button>
                    </div>
                  </div>

                  {/* Compact horizontal thumbnail strip (up to 8 local previews) */}
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {previewFiles.map((file, idx) => (
                      <div
                        key={`${file.name}-${file.size}-${idx}`}
                        className="w-16 h-16 shrink-0 rounded-[4px] border-2 border-outline bg-surface-container overflow-hidden relative"
                        title={`${file.name} (${formatBytes(file.size)})`}
                      >
                        {previewUrls[idx] ? (
                          <img
                            src={previewUrls[idx]}
                            alt={file.name}
                            className="w-full h-full object-cover"
                          />
                        ) : null}
                      </div>
                    ))}
                    {selectedImages.length > MAX_PREVIEW_THUMBS ? (
                      <div className="w-16 h-16 shrink-0 rounded-[4px] border-2 border-dashed border-outline bg-surface-container-high flex items-center justify-center font-mono text-[12px] font-bold text-on-surface tabular-nums">
                        +{selectedImages.length - MAX_PREVIEW_THUMBS}
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              {/* Compact Bordered Info Strip */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-[4px] bg-surface border-2 border-outline text-on-surface">
                <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                <p className="font-mono text-[12px] font-medium leading-4 tracking-[0.02em] text-on-surface">
                  Tip: Switch to Video tab to extract frames by custom Frame Interval (sec).
                </p>
              </div>
            </div>
          ) : (
            /* Tab 2 Panel: Extract from Video (.mp4) */
            <div role="tabpanel" className="flex flex-col gap-4">
              <input
                ref={videoInputRef}
                type="file"
                accept=".mp4,video/mp4"
                className="sr-only"
                onChange={(event) => {
                  if (event.target.files) {
                    handleStageVideo(event.target.files)
                  }
                  event.target.value = ''
                }}
              />

              {!selectedVideo ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => videoInputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      videoInputRef.current?.click()
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setIsDraggingVideo(true)
                  }}
                  onDragLeave={() => setIsDraggingVideo(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setIsDraggingVideo(false)
                    if (event.dataTransfer.files) {
                      handleStageVideo(event.dataTransfer.files)
                    }
                  }}
                  className={`w-full min-h-[164px] rounded-[6px] border-2 border-dashed border-outline transition-colors duration-120 ease-out flex flex-col items-center justify-center text-center px-6 py-6 gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                    isDraggingVideo
                      ? 'bg-primary/25'
                      : 'bg-surface hover:bg-surface-container-high'
                  }`}
                >
                  <div className="w-12 h-12 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] flex items-center justify-center text-on-surface">
                    <Video className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <p className="font-title text-[16px] font-bold leading-6 tracking-[-0.01em] text-on-surface">
                      Drag &amp; drop an .mp4 video here, or click to browse
                    </p>
                    <p className="font-mono text-[12px] font-medium leading-4 tracking-[0.02em] text-on-surface-variant tabular-nums uppercase">
                      MP4 ONLY • MAX 200 MB • EXTRACTS UP TO 100 KEYFRAMES PER SESSION
                    </p>
                  </div>
                </div>
              ) : (
                <div className="w-full rounded-[6px] border-2 border-outline bg-surface p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-10 h-10 rounded-[4px] bg-accent-mint border-2 border-outline text-on-accent-mint shrink-0">
                      <Film className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-[15px] font-bold text-on-surface truncate">
                        {selectedVideo.name}
                      </span>
                      <span className="font-mono text-[12px] text-on-surface-variant uppercase tabular-nums">
                        MP4 VIDEO • {formatBytes(selectedVideo.size)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVideo(null)
                      setValidationError(null)
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] font-label text-[13px] font-bold text-on-surface hover:bg-accent-coral transition-colors duration-120 ease-out cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Remove
                  </button>
                </div>
              )}

              {/* Inline Neo-Brutalist Video Extraction Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between gap-3 p-3 rounded-[4px] bg-surface border-2 border-outline">
                  <div className="flex flex-col gap-0.5">
                    <label
                      htmlFor="frame-interval-input"
                      className="font-mono text-[12px] font-bold text-on-surface uppercase"
                    >
                      Frame Interval (sec)
                    </label>
                    <span className="font-body text-[12px] text-on-surface-variant">
                      Extract 1 frame every N seconds
                    </span>
                  </div>
                  <input
                    id="frame-interval-input"
                    type="number"
                    min={0.1}
                    max={60}
                    step={0.1}
                    value={intervalSec}
                    onChange={(event) => {
                      const parsed = Number.parseFloat(event.target.value)
                      setIntervalSec(Number.isNaN(parsed) ? 0.1 : parsed)
                    }}
                    className="w-24 px-2.5 py-1.5 rounded-[4px] bg-surface-container border-2 border-outline text-on-surface font-mono text-[13px] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-ink"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-[4px] bg-surface border-2 border-outline">
                  <div className="flex flex-col gap-0.5">
                    <label
                      htmlFor="max-frames-input"
                      className="font-mono text-[12px] font-bold text-on-surface uppercase"
                    >
                      Max Frames
                    </label>
                    <span className="font-body text-[12px] text-on-surface-variant">
                      Cap extracted frames (1–100)
                    </span>
                  </div>
                  <input
                    id="max-frames-input"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={maxFrames}
                    onChange={(event) => {
                      const parsed = Number.parseInt(event.target.value, 10)
                      setMaxFrames(Number.isNaN(parsed) ? 1 : Math.min(100, Math.max(1, parsed)))
                    }}
                    className="w-24 px-2.5 py-1.5 rounded-[4px] bg-surface-container border-2 border-outline text-on-surface font-mono text-[13px] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-ink"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </article>

      {/* Quick Start Samples Section */}
      <section aria-label="Quick Start Samples" className="w-full flex flex-col gap-3">
        <span className="font-mono text-[13px] font-bold leading-[18px] tracking-[0.04em] text-on-surface uppercase">
          OR TRY A 1-CLICK SAMPLE DATASET
        </span>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {samples.map((sample) => {
            const isSelected = selectedSample === sample.name
            const accentStripClass =
              sample.name === 'ppe' ? 'bg-accent-sky' : 'bg-accent-mint'

            return (
              <div
                key={sample.name}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onClick={() => handleSelectSample(sample)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    handleSelectSample(sample)
                  }
                }}
                className={`h-full border-2 border-outline rounded-[6px] shadow-[4px_4px_0px_#09090B] overflow-hidden flex flex-col cursor-pointer hover:translate-x-[-1px] hover:translate-y-[-1px] hover:shadow-[5px_5px_0px_#09090B] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_#09090B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink transition-[transform,box-shadow,background-color] duration-120 ease-out ${
                  isSelected ? 'bg-surface-container-high ring-2 ring-ink' : 'bg-surface-container'
                }`}
              >
                <div className={`h-3 w-full ${accentStripClass} border-b-2 border-outline`} aria-hidden="true" />
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-title text-[15px] font-bold leading-[22px] tracking-[-0.005em] text-on-surface">
                        Sample: {sample.title}
                      </h2>
                      <p className="font-body text-[13px] font-normal leading-[18px] text-on-surface-variant tabular-nums">
                        {sample.subtitle}
                      </p>
                    </div>
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-ink text-on-ink font-mono text-[11px] font-bold uppercase shrink-0">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        SELECTED
                      </span>
                    ) : (
                      <ArrowUpRight className="w-[18px] h-[18px] text-on-surface shrink-0" aria-hidden="true" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sample.default_classes.map((clsName) => (
                      <span
                        key={clsName}
                        className="inline-flex items-center px-3 py-1 rounded-full bg-surface-container border-[1.5px] border-outline text-on-surface font-label text-[13px] font-semibold leading-[18px]"
                      >
                        {clsName}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Card 2 — 02 / DEFINE TARGET CLASSES */}
      <article className="w-full bg-surface-container border-2 border-outline rounded-[6px] shadow-[4px_4px_0px_#09090B] overflow-hidden flex flex-col">
        <header className="px-6 py-3 border-b-2 border-outline bg-surface-container flex items-center justify-between gap-3">
          <h2 className="font-mono text-[13px] font-bold leading-[18px] tracking-[0.04em] text-on-surface uppercase">
            02 / DEFINE TARGET CLASSES
          </h2>
          <span className="font-mono text-[12px] font-medium text-on-surface-variant tabular-nums uppercase">
            {classes.length} / {MAX_CLASSES} CLASSES
          </span>
        </header>

        <div className="p-6 flex flex-col gap-3">
          {/* Interactive Neo-Brutalist Tag/Chip Input Box */}
          <div
            onClick={() => classInputRef.current?.focus()}
            className="w-full min-h-[56px] px-3 py-2 rounded-[6px] bg-surface-container border-2 border-outline flex flex-wrap items-center gap-2 focus-within:ring-2 focus-within:ring-ink cursor-text"
          >
            {classes.map((clsName, index) => (
              <span
                key={`${clsName}-${index}`}
                style={{ backgroundColor: getClassColor(index) }}
                className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full border-[1.5px] border-outline text-ink font-label text-[13px] font-semibold leading-[18px]"
              >
                <span>{clsName}</span>
                <button
                  type="button"
                  aria-label={`Remove ${clsName}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    handleRemoveClass(index)
                  }}
                  className="inline-flex items-center justify-center w-4 h-4 rounded-full text-ink hover:bg-surface-container/50 transition-colors duration-120 ease-out cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </span>
            ))}

            <input
              ref={classInputRef}
              id="class-text-input"
              type="text"
              value={classInput}
              aria-label="Add target class"
              placeholder="Type target classes (e.g., hard hat, safety vest) and press Enter..."
              onChange={(event) => setClassInput(event.target.value)}
              onKeyDown={handleClassKeyDown}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData('text')
                if (pasted.includes(',')) {
                  event.preventDefault()
                  addClassesFromRaw(pasted)
                  setClassInput('')
                }
              }}
              className="flex-1 min-w-[240px] bg-transparent border-0 py-1 px-1 text-on-surface placeholder:text-on-surface-muted font-body text-[14px] font-medium leading-5 focus:ring-0 focus:outline-none"
            />
          </div>

          <p className="font-mono text-[11px] font-medium text-on-surface-muted">
            Press Enter or comma (,) to add a class prompt. Press Backspace on an empty input to remove the last chip.
          </p>
        </div>

        {/* Bottom Action Footer */}
        <footer className="px-6 py-4 border-t-2 border-outline bg-surface-container flex flex-wrap items-center justify-between gap-4">
          {/* Left: Inference Resolution Toggle */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[12px] font-medium leading-4 tracking-[0.02em] text-on-surface uppercase">
              INFERENCE RESOLUTION
            </span>
            <div
              role="radiogroup"
              aria-label="Inference Resolution"
              className="inline-flex items-center rounded-[6px] border-2 border-outline overflow-hidden"
            >
              <button
                type="button"
                role="radio"
                aria-checked={resolution === 640}
                onClick={() => onResolutionChange(640)}
                className={`px-3 py-1.5 border-r-2 border-outline font-label text-[13px] font-semibold leading-[18px] tabular-nums transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink cursor-pointer ${
                  resolution === 640
                    ? 'bg-ink text-on-ink'
                    : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                }`}
              >
                640px (Fast)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={resolution === 1280}
                onClick={() => onResolutionChange(1280)}
                className={`px-3 py-1.5 font-label text-[13px] font-semibold leading-[18px] tabular-nums transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink cursor-pointer ${
                  resolution === 1280
                    ? 'bg-ink text-on-ink'
                    : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                }`}
              >
                1280px (High Detail)
              </button>
            </div>
          </div>

          {/* Right: Primary CTA Button + concise disabled helper */}
          <div className="flex flex-col items-end gap-1.5">
            <button
              type="button"
              disabled={isRunDisabled}
              title={disabledReason ?? 'Run zero-shot auto-labeling with YOLOv8s-Worldv2'}
              onClick={() => {
                if (stagedSource && !isRunDisabled) {
                  onRunAutoLabeling(stagedSource)
                }
              }}
              className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[6px] border-2 border-outline font-label text-[14px] font-bold leading-5 transition-[background-color,transform,box-shadow] duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container ${
                isRunDisabled
                  ? 'bg-surface-container-high text-on-surface-muted cursor-not-allowed'
                  : 'bg-primary text-on-primary shadow-[4px_4px_0px_#09090B] hover:bg-primary-hover active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_#09090B] cursor-pointer'
              }`}
            >
              <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Run Auto-Labeling →</span>
            </button>
            {disabledReason ? (
              <span className="font-mono text-[11px] font-medium text-on-surface-muted text-right">
                {disabledReason}
              </span>
            ) : null}
          </div>
        </footer>
      </article>
    </main>
  )
}
