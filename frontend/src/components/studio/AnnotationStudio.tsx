import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import type { DetectionBox, SessionResponse } from '../../types/derivo'
import type { BBox } from '../../utils/nms'
import AnnotationCanvas, { type AnnotationCanvasHandle } from './AnnotationCanvas'
import CanvasToolbar, { type CanvasToolMode } from './CanvasToolbar'
import Filmstrip from './Filmstrip'
import InspectorPanel from './InspectorPanel'
import StudioSubBar from './StudioSubBar'

const MAX_HISTORY_SNAPSHOTS = 30
const MAX_CLASSES = 50

interface AnnotationStudioProps {
  session: SessionResponse
  annotations: Record<string, DetectionBox[]>
  filteredByImageId: Record<string, DetectionBox[]>
  historyVersion: number
  activeClasses: string[]
  confidenceThreshold: number
  iouThreshold: number
  excludedImageIds: string[]
  isBackendReady: boolean
  isProcessing: boolean
  isExportModalOpen: boolean
  studioError: string | null
  onAnnotationsChange: (nextAnnotations: Record<string, DetectionBox[]>) => void
  onActiveClassesChange: (nextClasses: string[]) => void
  onConfidenceChange: (value: number) => void
  onIouChange: (value: number) => void
  onToggleExcludeImage: (imageId: string) => void
  onRerunAi: () => void
  onExportClick: () => void
  onDismissStudioError: () => void
}

interface HistoryState {
  version: number
  undo: Array<Record<string, DetectionBox[]>>
  redo: Array<Record<string, DetectionBox[]>>
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function cloneAnnotationsSnapshot(
  source: Record<string, DetectionBox[]>,
): Record<string, DetectionBox[]> {
  const cloned: Record<string, DetectionBox[]> = {}
  for (const [imageId, boxes] of Object.entries(source)) {
    cloned[imageId] = boxes.map((box) => ({
      ...box,
      bbox: [...box.bbox] as BBox,
    }))
  }
  return cloned
}

export default function AnnotationStudio({
  session,
  annotations,
  filteredByImageId,
  historyVersion,
  activeClasses,
  confidenceThreshold,
  iouThreshold,
  excludedImageIds,
  isBackendReady,
  isProcessing,
  isExportModalOpen,
  studioError,
  onAnnotationsChange,
  onActiveClassesChange,
  onConfidenceChange,
  onIouChange,
  onToggleExcludeImage,
  onRerunAi,
  onExportClick,
  onDismissStudioError,
}: AnnotationStudioProps) {
  const canvasRef = useRef<AnnotationCanvasHandle | null>(null)

  const [activeIndex, setActiveIndex] = useState<number>(0)
  const [toolMode, setToolMode] = useState<CanvasToolMode>('select')
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null)
  const [activeDrawClassIndex, setActiveDrawClassIndex] = useState<number>(0)
  const [historyState, setHistoryState] = useState<HistoryState>({
    version: historyVersion,
    undo: [],
    redo: [],
  })

  // Undo & Redo stacks reset cleanly whenever historyVersion changes (e.g., Re-run AI)
  const undoStack = useMemo(
    () => (historyState.version === historyVersion ? historyState.undo : []),
    [historyState, historyVersion],
  )
  const redoStack = useMemo(
    () => (historyState.version === historyVersion ? historyState.redo : []),
    [historyState, historyVersion],
  )

  const safeActiveIndex = Math.min(activeIndex, Math.max(0, session.images.length - 1))
  const activeImage = session.images[safeActiveIndex]
  const safeDrawClassIndex = Math.min(
    activeDrawClassIndex,
    Math.max(0, activeClasses.length - 1),
  )
  const activeDrawClassName = activeClasses[safeDrawClassIndex] ?? 'object'

  const excludedImageSet = useMemo(() => new Set(excludedImageIds), [excludedImageIds])
  const isActiveExcluded = activeImage ? excludedImageSet.has(activeImage.id) : false

  const filteredCountsByImageId = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const img of session.images) {
      counts[img.id] = filteredByImageId[img.id]?.length ?? 0
    }
    return counts
  }, [filteredByImageId, session.images])

  // Compute total filtered box counts per class across all NON-excluded images
  const classTotalCounts = useMemo(() => {
    const totals: Record<number, number> = {}
    for (const img of session.images) {
      if (excludedImageSet.has(img.id)) continue
      const boxes = filteredByImageId[img.id] ?? []
      for (const box of boxes) {
        totals[box.class_id] = (totals[box.class_id] ?? 0) + 1
      }
    }
    return totals
  }, [excludedImageSet, filteredByImageId, session.images])

  const activeVisibleBoxes = useMemo(
    () => (activeImage ? (filteredByImageId[activeImage.id] ?? []) : []),
    [activeImage, filteredByImageId],
  )

  // Ensure selectedBoxId always refers to a currently visible box on the active image
  const effectiveSelectedBoxId = useMemo(() => {
    if (!selectedBoxId) return null
    return activeVisibleBoxes.some((box) => box.id === selectedBoxId) ? selectedBoxId : null
  }, [activeVisibleBoxes, selectedBoxId])

  const pushUndoAndUpdate = useCallback(
    (mutate: (current: Record<string, DetectionBox[]>) => Record<string, DetectionBox[]>) => {
      const snapshot = cloneAnnotationsSnapshot(annotations)
      setHistoryState((prev) => {
        const currentUndo = prev.version === historyVersion ? prev.undo : []
        return {
          version: historyVersion,
          undo: [...currentUndo.slice(-(MAX_HISTORY_SNAPSHOTS - 1)), snapshot],
          redo: [],
        }
      })
      onAnnotationsChange(mutate(annotations))
    },
    [annotations, historyVersion, onAnnotationsChange],
  )

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return
    const previousSnapshot = undoStack[undoStack.length - 1]
    const currentSnapshot = cloneAnnotationsSnapshot(annotations)

    setHistoryState({
      version: historyVersion,
      undo: undoStack.slice(0, -1),
      redo: [...redoStack.slice(-(MAX_HISTORY_SNAPSHOTS - 1)), currentSnapshot],
    })
    onAnnotationsChange(previousSnapshot)
  }, [annotations, historyVersion, onAnnotationsChange, redoStack, undoStack])

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return
    const nextSnapshot = redoStack[redoStack.length - 1]
    const currentSnapshot = cloneAnnotationsSnapshot(annotations)

    setHistoryState({
      version: historyVersion,
      undo: [...undoStack.slice(-(MAX_HISTORY_SNAPSHOTS - 1)), currentSnapshot],
      redo: redoStack.slice(0, -1),
    })
    onAnnotationsChange(nextSnapshot)
  }, [annotations, historyVersion, onAnnotationsChange, redoStack, undoStack])

  const handleSelectImageIndex = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(session.images.length - 1, nextIndex))
      setActiveIndex(clamped)
      setSelectedBoxId(null)
    },
    [session.images.length],
  )

  const handlePrevImage = useCallback(() => {
    if (safeActiveIndex > 0) {
      handleSelectImageIndex(safeActiveIndex - 1)
    }
  }, [handleSelectImageIndex, safeActiveIndex])

  const handleNextImage = useCallback(() => {
    if (safeActiveIndex < session.images.length - 1) {
      handleSelectImageIndex(safeActiveIndex + 1)
    }
  }, [handleSelectImageIndex, safeActiveIndex, session.images.length])

  const handleUpdateBoxBBox = useCallback(
    (boxId: string, nextBBox: BBox) => {
      if (!activeImage) return
      const imageId = activeImage.id
      pushUndoAndUpdate((current) => {
        const list = current[imageId] ?? []
        const updated = list.map((box) =>
          box.id === boxId
            ? {
                ...box,
                bbox: nextBBox,
                confidence: 1.0,
                source: 'manual' as const,
              }
            : box,
        )
        return { ...current, [imageId]: updated }
      })
    },
    [activeImage, pushUndoAndUpdate],
  )

  const handleCreateBox = useCallback(
    (bbox: BBox) => {
      if (!activeImage) return
      const imageId = activeImage.id
      const newBox: DetectionBox = {
        id: crypto.randomUUID(),
        class_id: safeDrawClassIndex,
        class_name: activeDrawClassName,
        bbox,
        confidence: 1.0,
        source: 'manual',
      }

      pushUndoAndUpdate((current) => ({
        ...current,
        [imageId]: [...(current[imageId] ?? []), newBox],
      }))
      setSelectedBoxId(newBox.id)
      setToolMode('select')
    },
    [activeDrawClassName, activeImage, pushUndoAndUpdate, safeDrawClassIndex],
  )

  const handleReassignBoxClass = useCallback(
    (boxId: string, nextClassId: number) => {
      if (!activeImage) return
      if (nextClassId < 0 || nextClassId >= activeClasses.length) return
      const imageId = activeImage.id
      const nextClassName = activeClasses[nextClassId]

      pushUndoAndUpdate((current) => {
        const list = current[imageId] ?? []
        const updated = list.map((box) =>
          box.id === boxId
            ? {
                ...box,
                class_id: nextClassId,
                class_name: nextClassName,
                confidence: 1.0,
                source: 'manual' as const,
              }
            : box,
        )
        return { ...current, [imageId]: updated }
      })
    },
    [activeClasses, activeImage, pushUndoAndUpdate],
  )

  const handleDeleteBox = useCallback(
    (boxId: string) => {
      if (!activeImage) return
      const imageId = activeImage.id
      pushUndoAndUpdate((current) => ({
        ...current,
        [imageId]: (current[imageId] ?? []).filter((box) => box.id !== boxId),
      }))
      if (selectedBoxId === boxId) {
        setSelectedBoxId(null)
      }
    },
    [activeImage, pushUndoAndUpdate, selectedBoxId],
  )

  const handleAddClass = useCallback(
    (rawName: string): string | null => {
      const trimmed = rawName.trim()
      if (!trimmed) {
        return 'Enter a non-empty class name.'
      }
      if (activeClasses.length >= MAX_CLASSES) {
        return `Maximum of ${MAX_CLASSES} classes reached.`
      }
      const exists = activeClasses.some(
        (existing) => existing.toLowerCase() === trimmed.toLowerCase(),
      )
      if (exists) {
        return `Class "${trimmed}" already exists.`
      }
      const nextClasses = [...activeClasses, trimmed]
      onActiveClassesChange(nextClasses)
      setActiveDrawClassIndex(nextClasses.length - 1)
      return null
    },
    [activeClasses, onActiveClassesChange],
  )

  // Global Studio keyboard shortcuts (ignored inside form controls, during inference, or while Export modal is open)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isProcessing || isExportModalOpen) return
      if (isEditableElement(document.activeElement)) return

      const lower = event.key.toLowerCase()
      const hasPrimaryMod = event.ctrlKey || event.metaKey

      // Redo: Ctrl+Y / Cmd+Y OR Ctrl+Shift+Z / Cmd+Shift+Z
      if (
        hasPrimaryMod &&
        !event.altKey &&
        ((lower === 'y' && !event.shiftKey) || (lower === 'z' && event.shiftKey))
      ) {
        event.preventDefault()
        handleRedo()
        return
      }

      // Undo: Ctrl+Z / Cmd+Z (without Shift)
      if (hasPrimaryMod && !event.shiftKey && !event.altKey && lower === 'z') {
        event.preventDefault()
        handleUndo()
        return
      }

      // Ignore other modifier combinations
      if (hasPrimaryMod || event.altKey) return

      if (lower === 'v') {
        event.preventDefault()
        setToolMode('select')
        return
      }

      if (lower === 'b') {
        event.preventDefault()
        setToolMode('draw')
        setSelectedBoxId(null)
        return
      }

      if (lower === 'a' || event.key === 'ArrowLeft') {
        event.preventDefault()
        handlePrevImage()
        return
      }

      if (lower === 'd' || event.key === 'ArrowRight') {
        event.preventDefault()
        handleNextImage()
        return
      }

      if (event.key === 'Escape') {
        event.preventDefault()
        setSelectedBoxId(null)
        return
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && effectiveSelectedBoxId) {
        event.preventDefault()
        handleDeleteBox(effectiveSelectedBoxId)
        return
      }

      if (/^[1-9]$/.test(event.key)) {
        const classIdx = Number.parseInt(event.key, 10) - 1
        if (classIdx < activeClasses.length) {
          event.preventDefault()
          if (effectiveSelectedBoxId) {
            handleReassignBoxClass(effectiveSelectedBoxId, classIdx)
          } else {
            setActiveDrawClassIndex(classIdx)
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    activeClasses.length,
    effectiveSelectedBoxId,
    handleDeleteBox,
    handleNextImage,
    handlePrevImage,
    handleReassignBoxClass,
    handleRedo,
    handleUndo,
    isExportModalOpen,
    isProcessing,
  ])

  if (!activeImage) {
    return null
  }

  return (
    <div className="h-[calc(100vh-56px)] w-full flex flex-col overflow-hidden">
      {/* Studio Context Sub-Bar */}
      <StudioSubBar
        sessionName={session.session_name}
        activeFilename={activeImage.filename}
        activeIndex={safeActiveIndex}
        totalImages={session.images.length}
        isExcluded={isActiveExcluded}
        canRerunAi={isBackendReady && activeClasses.length > 0}
        isProcessing={isProcessing}
        onPrevImage={handlePrevImage}
        onNextImage={handleNextImage}
        onToggleExclude={() => onToggleExcludeImage(activeImage.id)}
        onRerunAi={onRerunAi}
        onExportClick={onExportClick}
      />

      {/* Optional inline error banner (e.g., if Re-run AI fails) */}
      {studioError ? (
        <div
          role="alert"
          className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-accent-coral border-b-2 border-outline text-on-accent-coral"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-mono text-[12px] font-bold truncate">{studioError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={onDismissStudioError}
            className="inline-flex items-center justify-center w-6 h-6 rounded-[4px] bg-surface-container border-2 border-outline hover:bg-primary shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5 text-on-surface" />
          </button>
        </div>
      ) : null}

      {/* Full-Viewport 3-Column Studio Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* A. Left Vertical Canvas Toolbar (60px) */}
        <CanvasToolbar
          toolMode={toolMode}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          hasSelectedBox={effectiveSelectedBoxId !== null}
          onSelectTool={(mode) => {
            setToolMode(mode)
            if (mode === 'draw') {
              setSelectedBoxId(null)
            }
          }}
          onZoomIn={() => canvasRef.current?.zoomIn()}
          onZoomOut={() => canvasRef.current?.zoomOut()}
          onResetView={() => canvasRef.current?.resetView()}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onDeleteSelected={() => {
            if (effectiveSelectedBoxId) {
              handleDeleteBox(effectiveSelectedBoxId)
            }
          }}
        />

        {/* B. Center Interactive Konva Canvas + Bottom Filmstrip */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <AnnotationCanvas
            ref={canvasRef}
            image={activeImage}
            boxes={activeVisibleBoxes}
            selectedBoxId={effectiveSelectedBoxId}
            toolMode={toolMode}
            activeDrawClassIndex={safeDrawClassIndex}
            activeDrawClassName={activeDrawClassName}
            isExcluded={isActiveExcluded}
            onSelectBox={setSelectedBoxId}
            onUpdateBoxBBox={handleUpdateBoxBBox}
            onCreateBox={handleCreateBox}
          />

          <Filmstrip
            images={session.images}
            activeIndex={safeActiveIndex}
            filteredCountsByImageId={filteredCountsByImageId}
            excludedImageSet={excludedImageSet}
            onSelectIndex={handleSelectImageIndex}
          />
        </main>

        {/* C. Right Inspector & Analytics Panel (330px) */}
        <InspectorPanel
          images={session.images}
          filteredByImageId={filteredByImageId}
          excludedImageSet={excludedImageSet}
          activeClasses={activeClasses}
          activeDrawClassIndex={safeDrawClassIndex}
          classTotalCounts={classTotalCounts}
          confidenceThreshold={confidenceThreshold}
          iouThreshold={iouThreshold}
          visibleBoxes={activeVisibleBoxes}
          selectedBoxId={effectiveSelectedBoxId}
          onSelectDrawClass={setActiveDrawClassIndex}
          onAddClass={handleAddClass}
          onConfidenceChange={onConfidenceChange}
          onIouChange={onIouChange}
          onSelectBox={(boxId) => {
            setToolMode('select')
            setSelectedBoxId(boxId)
          }}
          onReassignBoxClass={handleReassignBoxClass}
          onDeleteBox={handleDeleteBox}
        />
      </div>
    </div>
  )
}
