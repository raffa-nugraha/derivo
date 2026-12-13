import { Check, Loader2 } from 'lucide-react'

interface ProcessingOverlayProps {
  isOpen: boolean
  currentPhase: 1 | 2
  step1Label: string
  step2Label?: string
  detailText?: string
}

export default function ProcessingOverlay({
  isOpen,
  currentPhase,
  step1Label,
  step2Label = 'Running YOLOv8s-Worldv2 zero-shot inference...',
  detailText,
}: ProcessingOverlayProps) {
  if (!isOpen) return null

  const step1Done = currentPhase === 2

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="processing-overlay-title"
      className="fixed inset-0 z-50 bg-ink/55 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-surface-container border-2 border-outline rounded-[6px] shadow-[6px_6px_0px_#09090B] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3 border-b-2 border-outline bg-primary flex items-center justify-between gap-3">
          <h2
            id="processing-overlay-title"
            className="font-mono text-[13px] font-bold tracking-[0.04em] text-on-primary uppercase"
          >
            AUTO-LABELING PIPELINE
          </h2>
          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-surface-container border-[1.5px] border-outline text-on-surface uppercase tabular-nums">
            STEP {currentPhase} / 2
          </span>
        </div>

        {/* Body */}
        <div className="p-6 flex flex-col gap-5">
          {/* 2-Step Checklist */}
          <ol className="flex flex-col gap-3">
            {/* Step 1 */}
            <li
              className={`flex items-center gap-3 p-3 rounded-[6px] border-2 border-outline ${
                step1Done ? 'bg-accent-mint/25' : 'bg-primary/25'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[4px] border-2 border-outline flex items-center justify-center shrink-0 ${
                  step1Done ? 'bg-accent-mint text-on-accent-mint' : 'bg-primary text-on-primary'
                }`}
              >
                {step1Done ? (
                  <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-mono text-[11px] font-bold uppercase text-on-surface-variant">
                  STEP 1 / 2 {step1Done ? '• COMPLETE' : '• IN PROGRESS'}
                </span>
                <span className="font-title text-[14px] font-bold text-on-surface">
                  {step1Label}
                </span>
              </div>
            </li>

            {/* Step 2 */}
            <li
              className={`flex items-center gap-3 p-3 rounded-[6px] border-2 border-outline ${
                currentPhase === 2 ? 'bg-primary/25' : 'bg-surface opacity-70'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-[4px] border-2 border-outline flex items-center justify-center shrink-0 ${
                  currentPhase === 2
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high text-on-surface-muted'
                }`}
              >
                {currentPhase === 2 ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="font-mono text-[11px] font-bold">2</span>
                )}
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-mono text-[11px] font-bold uppercase text-on-surface-variant">
                  STEP 2 / 2 {currentPhase === 2 ? '• IN PROGRESS' : '• WAITING'}
                </span>
                <span className="font-title text-[14px] font-bold text-on-surface">
                  {step2Label}
                </span>
              </div>
            </li>
          </ol>

          {/* Animated Neo-Brutalist Progress Bar */}
          <div className="flex flex-col gap-2">
            <div className="w-full h-4 rounded-[4px] bg-surface border-2 border-outline overflow-hidden relative">
              <div className="h-full w-1/3 bg-primary border-r-2 border-l-2 border-outline brutal-progress-bar" />
            </div>
            {detailText ? (
              <p className="font-mono text-[11px] font-medium text-on-surface-variant truncate">
                {detailText}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
