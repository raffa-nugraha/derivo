import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  getHealth,
  loadSample,
  runAutoLabel,
  uploadImages,
  uploadVideo,
} from './api/client'
import Navbar, { type BackendConnectionStatus } from './components/Navbar'
import ProcessingOverlay from './components/ProcessingOverlay'
import SetupView from './components/SetupView'
import ExportModal from './components/studio/ExportModal'
import type {
  DetectionBox,
  HealthResponse,
  InferenceResolution,
  SessionResponse,
  StagedDataSource,
  WorkflowStep,
} from './types/derivo'
import { filterDetections } from './utils/nms'

const AnnotationStudio = lazy(() => import('./components/studio/AnnotationStudio'))

interface ProcessingState {
  phase: 1 | 2
  step1Label: string
}

const DEFAULT_CONFIDENCE_THRESHOLD = 0.3
const DEFAULT_IOU_THRESHOLD = 0.45

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [connectionStatus, setConnectionStatus] =
    useState<BackendConnectionStatus>('connecting')
  const [activeStep, setActiveStep] = useState<WorkflowStep>('setup')
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false)

  // Shared Studio state (shared across Canvas, Analytics, and Export Modal)
  const [currentSession, setCurrentSession] = useState<SessionResponse | null>(null)
  const [annotations, setAnnotations] = useState<Record<string, DetectionBox[]>>({})
  const [historyVersion, setHistoryVersion] = useState<number>(0)
  const [activeClasses, setActiveClasses] = useState<string[]>([])
  const [confidenceThreshold, setConfidenceThreshold] = useState<number>(
    DEFAULT_CONFIDENCE_THRESHOLD,
  )
  const [iouThreshold, setIouThreshold] = useState<number>(DEFAULT_IOU_THRESHOLD)
  const [excludedImageIds, setExcludedImageIds] = useState<string[]>([])
  const [inferenceResolution, setInferenceResolution] = useState<InferenceResolution>(640)
  const [hasInferenceResult, setHasInferenceResult] = useState<boolean>(false)

  const [processingState, setProcessingState] = useState<ProcessingState | null>(null)
  const [pipelineError, setPipelineError] = useState<string | null>(null)
  const [studioError, setStudioError] = useState<string | null>(null)

  const applyHealthResult = useCallback((payload: HealthResponse) => {
    setHealth(payload)
    if (payload.status === 'ok' && payload.model_loaded) {
      setConnectionStatus('ready')
    } else {
      setConnectionStatus('loading_model')
    }
  }, [])

  const retryHealthCheck = useCallback(async () => {
    setConnectionStatus('connecting')
    try {
      const payload = await getHealth()
      applyHealthResult(payload)
    } catch {
      setHealth(null)
      setConnectionStatus('offline')
    }
  }, [applyHealthResult])

  useEffect(() => {
    const controller = new AbortController()
    void getHealth(controller.signal)
      .then(applyHealthResult)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }
        setHealth(null)
        setConnectionStatus('offline')
      })
    return () => controller.abort()
  }, [applyHealthResult])

  const hasStudioResult = currentSession !== null && hasInferenceResult

  // Single source of truth for client-side filtered detections across Studio, Analytics & Export
  const filteredAnnotations = useMemo(() => {
    if (!currentSession) return {}
    const filtered: Record<string, DetectionBox[]> = {}
    for (const img of currentSession.images) {
      const rawBoxes = annotations[img.id] ?? []
      filtered[img.id] = filterDetections(rawBoxes, confidenceThreshold, iouThreshold)
    }
    return filtered
  }, [annotations, confidenceThreshold, currentSession, iouThreshold])

  const handleSelectStep = (step: WorkflowStep) => {
    if (step === 'export') {
      if (currentSession) {
        setActiveStep('studio')
        setIsExportModalOpen(true)
      }
      return
    }
    setIsExportModalOpen(false)
    setActiveStep(step)
  }

  const handleToggleExcludeImage = useCallback((imageId: string) => {
    setExcludedImageIds((prev) =>
      prev.includes(imageId) ? prev.filter((id) => id !== imageId) : [...prev, imageId],
    )
  }, [])

  const handleRunAutoLabeling = async (source: StagedDataSource) => {
    setPipelineError(null)
    setStudioError(null)
    setIsExportModalOpen(false)

    const step1Label =
      source.kind === 'images'
        ? 'Uploading images...'
        : source.kind === 'video'
          ? 'Extracting video frames...'
          : 'Loading sample dataset...'

    setProcessingState({ phase: 1, step1Label })

    try {
      // Step 1/2: Ingest images, extract video frames, or load sample dataset
      let session: SessionResponse
      if (source.kind === 'images') {
        session = await uploadImages(source.files)
      } else if (source.kind === 'video') {
        session = await uploadVideo(source.file, source.intervalSec, source.maxFrames)
      } else {
        session = await loadSample(source.sampleName)
      }

      // Step 2/2: Run YOLOv8s-Worldv2 zero-shot inference
      setProcessingState({ phase: 2, step1Label })
      const result = await runAutoLabel(
        session.session_id,
        activeClasses,
        inferenceResolution,
      )

      setCurrentSession(session)
      setAnnotations(result.annotations)
      setHistoryVersion((prev) => prev + 1)
      setActiveClasses(result.classes)
      setExcludedImageIds([])
      setHasInferenceResult(true)
      setProcessingState(null)
      setActiveStep('studio')
    } catch (error) {
      setProcessingState(null)
      setPipelineError(
        error instanceof Error
          ? error.message
          : 'Auto-labeling failed due to an unexpected error.',
      )
    }
  }

  /** Re-run YOLO-World inference on the active session while preserving manual edits. */
  const handleRerunAi = async () => {
    if (!currentSession || activeClasses.length === 0) return

    setStudioError(null)
    setIsExportModalOpen(false)
    setProcessingState({ phase: 2, step1Label: 'Using active session images' })

    try {
      const result = await runAutoLabel(
        currentSession.session_id,
        activeClasses,
        inferenceResolution,
      )

      const classIndexByName = new Map<string, number>()
      result.classes.forEach((clsName, idx) => {
        classIndexByName.set(clsName.toLowerCase(), idx)
      })

      const mergedAnnotations: Record<string, DetectionBox[]> = {}
      for (const img of currentSession.images) {
        const freshAiBoxes = (result.annotations[img.id] ?? []).filter(
          (box) => box.source === 'ai',
        )
        const existingManualBoxes = (annotations[img.id] ?? [])
          .filter((box) => box.source === 'manual')
          .flatMap((box) => {
            const matchedClassId = classIndexByName.get(box.class_name.toLowerCase())
            if (matchedClassId === undefined) {
              return []
            }
            return [
              {
                ...box,
                class_id: matchedClassId,
                class_name: result.classes[matchedClassId],
              },
            ]
          })

        mergedAnnotations[img.id] = [...freshAiBoxes, ...existingManualBoxes]
      }

      setAnnotations(mergedAnnotations)
      setHistoryVersion((prev) => prev + 1)
      setActiveClasses(result.classes)
      setHasInferenceResult(true)
      setProcessingState(null)
    } catch (error) {
      setProcessingState(null)
      setStudioError(
        error instanceof Error
          ? error.message
          : 'Re-running AI inference failed unexpectedly.',
      )
    }
  }

  const navbarActiveStep: WorkflowStep = isExportModalOpen ? 'export' : activeStep

  return (
    <div
      className={
        activeStep === 'studio'
          ? 'h-screen w-full flex flex-col overflow-hidden'
          : 'min-h-screen flex flex-col'
      }
    >
      <Navbar
        activeStep={navbarActiveStep}
        canAccessStudio={hasStudioResult}
        canAccessExport={currentSession !== null}
        connectionStatus={connectionStatus}
        health={health}
        onSelectStep={handleSelectStep}
        onRetryHealth={() => void retryHealthCheck()}
      />

      {activeStep === 'setup' ? (
        <SetupView
          isBackendReady={connectionStatus === 'ready'}
          isProcessing={processingState !== null}
          classes={activeClasses}
          resolution={inferenceResolution}
          pipelineError={pipelineError}
          onClassesChange={setActiveClasses}
          onResolutionChange={setInferenceResolution}
          onDismissPipelineError={() => setPipelineError(null)}
          onRunAutoLabeling={(source) => void handleRunAutoLabeling(source)}
        />
      ) : currentSession ? (
        <Suspense
          fallback={
            <div className="h-[calc(100vh-56px)] w-full bg-surface arch-grid-bg flex items-center justify-center">
              <div className="px-5 py-3 rounded-[6px] bg-surface-container border-2 border-outline shadow-[4px_4px_0px_#09090B] font-mono text-[13px] font-bold uppercase text-on-surface">
                LOADING ANNOTATION STUDIO...
              </div>
            </div>
          }
        >
          <AnnotationStudio
            key={currentSession.session_id}
            session={currentSession}
            annotations={annotations}
            filteredByImageId={filteredAnnotations}
            historyVersion={historyVersion}
            activeClasses={activeClasses}
            confidenceThreshold={confidenceThreshold}
            iouThreshold={iouThreshold}
            excludedImageIds={excludedImageIds}
            isBackendReady={connectionStatus === 'ready'}
            isProcessing={processingState !== null}
            isExportModalOpen={isExportModalOpen}
            studioError={studioError}
            onAnnotationsChange={setAnnotations}
            onActiveClassesChange={setActiveClasses}
            onConfidenceChange={setConfidenceThreshold}
            onIouChange={setIouThreshold}
            onToggleExcludeImage={handleToggleExcludeImage}
            onRerunAi={() => void handleRerunAi()}
            onExportClick={() => setIsExportModalOpen(true)}
            onDismissStudioError={() => setStudioError(null)}
          />
        </Suspense>
      ) : null}

      {currentSession ? (
        <ExportModal
          isOpen={isExportModalOpen}
          session={currentSession}
          activeClasses={activeClasses}
          filteredAnnotations={filteredAnnotations}
          excludedImageIds={excludedImageIds}
          onClose={() => setIsExportModalOpen(false)}
        />
      ) : null}

      <ProcessingOverlay
        isOpen={processingState !== null}
        currentPhase={processingState?.phase ?? 1}
        step1Label={processingState?.step1Label ?? 'Preparing session...'}
        detailText={`Target classes (${activeClasses.length}): ${activeClasses.join(', ')} • ${inferenceResolution}px`}
      />
    </div>
  )
}
