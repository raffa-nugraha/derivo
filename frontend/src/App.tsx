import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Info, X } from 'lucide-react'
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
import type {
  DetectionBox,
  HealthResponse,
  InferenceResolution,
  SessionResponse,
  StagedDataSource,
  WorkflowStep,
} from './types/derivo'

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

  // Shared Studio state (lifted here to share with Analytics & Export Modal in Phase 6)
  const [currentSession, setCurrentSession] = useState<SessionResponse | null>(null)
  const [annotations, setAnnotations] = useState<Record<string, DetectionBox[]>>({})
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
  const [exportPlaceholderNotice, setExportPlaceholderNotice] = useState<boolean>(false)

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

  const handleSelectStep = (step: WorkflowStep) => {
    if (step === 'export') {
      if (currentSession) {
        setExportPlaceholderNotice(true)
      }
      return
    }
    setExportPlaceholderNotice(false)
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
    setExportPlaceholderNotice(false)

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
    setExportPlaceholderNotice(false)
    setProcessingState({ phase: 2, step1Label: 'Using active session images' })

    try {
      const result = await runAutoLabel(
        currentSession.session_id,
        activeClasses,
        inferenceResolution,
      )

      // Build case-insensitive lookup from class name -> updated class_id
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

  return (
    <div
      className={
        activeStep === 'studio'
          ? 'h-screen w-full flex flex-col overflow-hidden'
          : 'min-h-screen flex flex-col'
      }
    >
      <Navbar
        activeStep={activeStep}
        canAccessStudio={hasStudioResult}
        canAccessExport={currentSession !== null}
        connectionStatus={connectionStatus}
        health={health}
        onSelectStep={handleSelectStep}
        onRetryHealth={() => void retryHealthCheck()}
      />

      {/* Floating Neo-Brutalist Export Placeholder Toast (Phase 6 handoff) */}
      {exportPlaceholderNotice ? (
        <div
          role="status"
          className="fixed top-[68px] left-1/2 -translate-x-1/2 z-50 flex items-center justify-between gap-3 px-4 py-2.5 rounded-[6px] bg-primary border-2 border-outline shadow-[4px_4px_0px_#09090B] text-on-primary max-w-[92vw]"
        >
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-mono text-[12px] font-bold uppercase">
              Export Dataset (.zip) modal will be enabled in Phase 6.
            </span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setExportPlaceholderNotice(false)}
            className="inline-flex items-center justify-center w-6 h-6 rounded-[4px] bg-surface-container border-2 border-outline hover:bg-surface-container-high shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5 text-on-surface" />
          </button>
        </div>
      ) : null}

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
            activeClasses={activeClasses}
            confidenceThreshold={confidenceThreshold}
            iouThreshold={iouThreshold}
            excludedImageIds={excludedImageIds}
            isBackendReady={connectionStatus === 'ready'}
            isProcessing={processingState !== null}
            studioError={studioError}
            onAnnotationsChange={setAnnotations}
            onActiveClassesChange={setActiveClasses}
            onConfidenceChange={setConfidenceThreshold}
            onIouChange={setIouThreshold}
            onToggleExcludeImage={handleToggleExcludeImage}
            onRerunAi={() => void handleRerunAi()}
            onExportClick={() => setExportPlaceholderNotice(true)}
            onDismissStudioError={() => setStudioError(null)}
          />
        </Suspense>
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
