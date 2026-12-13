import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Download, Loader2, X } from 'lucide-react'
import { exportDataset } from '../../api/client'
import type { DetectionBox, ExportBox, SessionResponse } from '../../types/derivo'

interface ExportModalProps {
  isOpen: boolean
  session: SessionResponse
  activeClasses: string[]
  filteredAnnotations: Record<string, DetectionBox[]>
  excludedImageIds: string[]
  onClose: () => void
}

export default function ExportModal({
  isOpen,
  session,
  activeClasses,
  filteredAnnotations,
  excludedImageIds,
  onClose,
}: ExportModalProps) {
  const [trainPercent, setTrainPercent] = useState<number>(80)
  const [includeEmpty, setIncludeEmpty] = useState<boolean>(true)
  const [includeCoco, setIncludeCoco] = useState<boolean>(false)
  const [isExporting, setIsExporting] = useState<boolean>(false)
  const [exportError, setExportError] = useState<string | null>(null)

  // Close modal on Escape key when not actively exporting
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isExporting) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isExporting, isOpen, onClose])

  const excludedSet = useMemo(() => new Set(excludedImageIds), [excludedImageIds])

  const readiness = useMemo(() => {
    let nonExcludedBackground = 0
    let totalBoxes = 0
    let activeExportCount = 0
    let exportBytes = 0

    for (const img of session.images) {
      if (excludedSet.has(img.id)) continue

      const boxes = filteredAnnotations[img.id] ?? []
      const isBackground = boxes.length === 0
      if (isBackground) {
        nonExcludedBackground += 1
        if (!includeEmpty) continue
      }

      activeExportCount += 1
      exportBytes += img.size_bytes
      totalBoxes += boxes.length
    }

    const excludedCount = excludedSet.size
    const isSingleFolder = trainPercent >= 100 || activeExportCount <= 1
    let trainCount = 0
    let valCount = 0

    if (activeExportCount > 0) {
      if (isSingleFolder) {
        trainCount = activeExportCount
        valCount = 0
      } else {
        trainCount = Math.max(
          1,
          Math.min(activeExportCount - 1, Math.round((activeExportCount * trainPercent) / 100)),
        )
        valCount = activeExportCount - trainCount
      }
    }

    const estMb =
      exportBytes === 0 ? '0.0' : Math.max(0.1, exportBytes / (1024 * 1024)).toFixed(1)

    return {
      activeExportCount,
      totalBoxes,
      nonExcludedBackground,
      excludedCount,
      isSingleFolder,
      trainCount,
      valCount,
      estMb,
    }
  }, [excludedSet, filteredAnnotations, includeEmpty, session.images, trainPercent])

  const archiveTreeText = useMemo(() => {
    const lines = ['derivo_dataset_export.zip', '├── data.yaml', '├── classes.txt']
    if (includeCoco) {
      lines.push('├── annotations_coco.json')
    }
    const showVal = !readiness.isSingleFolder && readiness.valCount > 0
    const trainPrefix = showVal ? '├──' : '└──'
    lines.push(
      `${trainPrefix} train/  (images/ & labels/ — ${readiness.trainCount} ${
        readiness.trainCount === 1 ? 'file' : 'files'
      })`,
    )
    if (showVal) {
      lines.push(
        `└── val/    (images/ & labels/ — ${readiness.valCount} ${
          readiness.valCount === 1 ? 'file' : 'files'
        })`,
      )
    }
    return lines.join('\n')
  }, [includeCoco, readiness.isSingleFolder, readiness.trainCount, readiness.valCount])

  if (!isOpen) return null

  const formattedSessionTag = session.session_name
    .replace(/^Sample:\s*/i, '')
    .trim()
    .toUpperCase()

  // Exact thumb alignment percentage on min=50, max=100 slider track
  const thumbPositionPercent = ((trainPercent - 50) / (100 - 50)) * 100
  const valPercent = readiness.isSingleFolder ? 0 : 100 - trainPercent
  const displayTrainPercent = readiness.isSingleFolder ? 100 : trainPercent
  const splitBadgeText = readiness.isSingleFolder
    ? '100% SINGLE FOLDER'
    : `${trainPercent}% TRAIN / ${100 - trainPercent}% VAL`

  const handleDownloadExport = async () => {
    if (readiness.activeExportCount === 0) {
      setExportError('No active images available to export with current filters.')
      return
    }
    if (activeClasses.length === 0) {
      setExportError('At least one class is required to export a dataset.')
      return
    }

    setExportError(null)
    setIsExporting(true)

    try {
      const exportAnnotations: Record<string, ExportBox[]> = {}
      for (const img of session.images) {
        const boxes = filteredAnnotations[img.id] ?? []
        exportAnnotations[img.id] = boxes.map((box) => ({
          class_id: box.class_id,
          class_name: box.class_name,
          bbox: box.bbox,
          confidence: box.confidence,
          source: box.source,
        }))
      }

      const zipBlob = await exportDataset(session.session_id, {
        classes: activeClasses,
        annotations: exportAnnotations,
        excluded_image_ids: excludedImageIds,
        train_ratio: trainPercent / 100,
        include_empty: includeEmpty,
        include_coco: includeCoco,
        seed: 42,
      })

      const downloadUrl = URL.createObjectURL(zipBlob)
      const anchor = document.createElement('a')
      anchor.href = downloadUrl
      anchor.download = 'derivo_dataset_export.zip'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(downloadUrl)
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Dataset export failed unexpectedly.',
      )
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isExporting) {
          onClose()
        }
      }}
      className="fixed inset-x-0 top-[56px] bottom-0 z-30 bg-[#09090B]/45 flex items-center justify-center p-4 overflow-y-auto"
    >
      <section className="w-full max-w-[640px] bg-surface-container border-2 border-outline rounded-[6px] shadow-[6px_6px_0px_#09090B] overflow-hidden flex flex-col my-auto">
        {/* A. Modal Header */}
        <header className="px-6 py-4 border-b-2 border-outline bg-surface-container flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5 min-w-0">
            <h1
              id="export-modal-title"
              className="font-headline text-[16px] font-bold leading-6 tracking-[-0.01em] text-on-surface uppercase"
            >
              EXPORT DATASET (.ZIP)
            </h1>
            <p className="font-mono text-[12px] font-medium leading-4 tracking-[0.02em] text-on-surface-variant uppercase truncate">
              SESSION: {formattedSessionTag} • YOLOv8 FORMAT
            </p>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Close export modal"
            className="w-9 h-9 rounded-[4px] bg-surface-container border-2 border-outline flex items-center justify-center text-on-surface hover:bg-surface-container-high disabled:opacity-50 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink shrink-0 cursor-pointer"
          >
            <X className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </header>

        {/* B. 4-Column Dataset Readiness Summary Bar */}
        <div className="grid grid-cols-4 bg-surface border-b-2 border-outline">
          <div className="px-4 py-3 border-r-2 border-outline flex flex-col gap-0.5">
            <span className="font-headline text-[20px] font-bold leading-7 text-on-surface tabular-nums">
              {readiness.activeExportCount}
            </span>
            <span className="font-mono text-[11px] font-medium text-on-surface-variant uppercase">
              ACTIVE IMAGES
            </span>
          </div>
          <div className="px-4 py-3 border-r-2 border-outline flex flex-col gap-0.5">
            <span className="font-headline text-[20px] font-bold leading-7 text-on-surface tabular-nums">
              {readiness.totalBoxes}
            </span>
            <span className="font-mono text-[11px] font-medium text-on-surface-variant uppercase">
              TOTAL BOXES
            </span>
          </div>
          <div className="px-4 py-3 border-r-2 border-outline flex flex-col gap-0.5">
            <span className="font-headline text-[20px] font-bold leading-7 text-on-surface tabular-nums">
              {readiness.nonExcludedBackground}
            </span>
            <span className="font-mono text-[11px] font-medium text-on-surface-variant uppercase">
              BACKGROUND
            </span>
          </div>
          <div className="px-4 py-3 flex flex-col gap-0.5">
            <span className="font-headline text-[20px] font-bold leading-7 text-on-surface tabular-nums">
              {readiness.excludedCount}
            </span>
            <span className="font-mono text-[11px] font-medium text-on-surface-variant uppercase">
              EXCLUDED
            </span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 flex flex-col gap-5">
          {/* Inline Error Alert Banner */}
          {exportError || readiness.activeExportCount === 0 ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-[4px] bg-accent-coral border-2 border-outline shadow-[2px_2px_0px_#09090B] text-on-accent-coral"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="font-mono text-[12px] font-bold">
                  {exportError ??
                    'No active images remain with current filters. Restore excluded images or enable background images.'}
                </span>
              </div>
              {exportError ? (
                <button
                  type="button"
                  aria-label="Dismiss export error"
                  onClick={() => setExportError(null)}
                  className="inline-flex items-center justify-center w-6 h-6 rounded-[4px] bg-surface-container border border-outline shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 text-on-surface" />
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Section 1 — TRAIN / VALIDATION SPLIT */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="export-split-slider"
                className="font-mono text-[12px] font-bold tracking-[0.04em] text-on-surface uppercase"
              >
                TRAIN / VALIDATION SPLIT
              </label>
              <span className="px-2.5 py-0.5 rounded-[4px] bg-surface border-2 border-outline font-mono text-[12px] font-bold text-on-surface tabular-nums uppercase">
                {splitBadgeText}
              </span>
            </div>

            <input
              id="export-split-slider"
              type="range"
              min={50}
              max={100}
              step={5}
              value={trainPercent}
              onChange={(event) => setTrainPercent(Number.parseInt(event.target.value, 10))}
              className="split-slider"
              style={{
                background: `linear-gradient(to right, #60A5FA 0%, #60A5FA ${thumbPositionPercent}%, #2DD4BF ${thumbPositionPercent}%, #2DD4BF 100%)`,
              }}
            />

            <div className="flex items-center justify-between gap-3 font-mono text-[12px] font-medium text-on-surface tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 bg-accent-sky border border-outline inline-block shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Train: {readiness.trainCount}{' '}
                  {readiness.trainCount === 1 ? 'image' : 'images'} ({displayTrainPercent}%)
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 bg-accent-mint border border-outline inline-block shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Val: {readiness.valCount}{' '}
                  {readiness.valCount === 1 ? 'image' : 'images'} ({valPercent}%)
                </span>
              </span>
            </div>
          </div>

          {/* Section 2 — EXPORT OPTIONS */}
          <div className="flex flex-col gap-2">
            <span className="font-mono text-[12px] font-bold tracking-[0.04em] text-on-surface uppercase">
              EXPORT OPTIONS
            </span>

            {/* Toggle 1: Include background images */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[4px] bg-surface-container border-2 border-outline">
              <div className="flex flex-col">
                <span className="font-label text-[13px] font-semibold text-on-surface">
                  Include background images (empty .txt)
                </span>
                <span className="font-body text-[12px] text-on-surface-variant">
                  Helps reduce false positives during YOLO training
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeEmpty}
                aria-label="Include background images (empty .txt)"
                onClick={() => {
                  setIncludeEmpty((prev) => !prev)
                  setExportError(null)
                }}
                className={`w-12 h-7 shrink-0 p-1 rounded-[4px] border-2 border-outline flex items-center transition-colors duration-120 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                  includeEmpty ? 'bg-primary justify-end' : 'bg-surface-container justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-[3px] bg-ink" aria-hidden="true" />
              </button>
            </div>

            {/* Toggle 2: Also include COCO JSON format */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[4px] bg-surface-container border-2 border-outline">
              <div className="flex flex-col">
                <span className="font-label text-[13px] font-semibold text-on-surface">
                  Also include COCO JSON format
                </span>
                <span className="font-mono text-[11px] text-on-surface-variant">
                  Adds annotations_coco.json to the archive root
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeCoco}
                aria-label="Also include COCO JSON format"
                onClick={() => setIncludeCoco((prev) => !prev)}
                className={`w-12 h-7 shrink-0 p-1 rounded-[4px] border-2 border-outline flex items-center transition-colors duration-120 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                  includeCoco ? 'bg-primary justify-end' : 'bg-surface-container justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-[3px] bg-ink" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Section 3 — OUTPUT ARCHIVE PREVIEW */}
          <div className="flex flex-col gap-2">
            <span className="font-mono text-[12px] font-bold tracking-[0.04em] text-on-surface uppercase">
              OUTPUT ARCHIVE PREVIEW
            </span>
            <pre className="p-3.5 rounded-[4px] bg-ink text-on-ink border-2 border-outline font-mono text-[12px] leading-relaxed overflow-x-auto m-0">
              {archiveTreeText}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <footer className="px-6 py-4 border-t-2 border-outline bg-surface-container flex flex-wrap items-center justify-between gap-4">
          <span className="font-mono text-[12px] font-medium text-on-surface-variant uppercase tabular-nums">
            EST. ARCHIVE SIZE: ~{readiness.estMb} MB
          </span>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              className="px-4 py-2 rounded-[6px] bg-surface-container text-on-surface border-2 border-outline font-label text-[13px] font-semibold hover:bg-surface-container-high disabled:opacity-50 transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={isExporting || readiness.activeExportCount === 0}
              onClick={() => void handleDownloadExport()}
              className={`inline-flex items-center gap-2 px-5 py-2 rounded-[6px] border-2 border-outline font-label text-[14px] font-bold transition-[background-color,transform,box-shadow] duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                isExporting || readiness.activeExportCount === 0
                  ? 'bg-surface-container-high text-on-surface-muted cursor-not-allowed'
                  : 'bg-primary text-on-primary shadow-[4px_4px_0px_#09090B] hover:bg-primary-hover active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0px_#09090B] cursor-pointer'
              }`}
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
                  <span>Generating .ZIP...</span>
                </>
              ) : (
                <>
                  <Download className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span>Download .ZIP Archive</span>
                </>
              )}
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}
