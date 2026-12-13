import type { HealthResponse, WorkflowStep } from '../types/derivo'

export type BackendConnectionStatus = 'connecting' | 'ready' | 'loading_model' | 'offline'

interface NavbarProps {
  activeStep: WorkflowStep
  canAccessStudio: boolean
  canAccessExport: boolean
  connectionStatus: BackendConnectionStatus
  health: HealthResponse | null
  onSelectStep: (step: WorkflowStep) => void
  onRetryHealth?: () => void
}

export default function Navbar({
  activeStep,
  canAccessStudio,
  canAccessExport,
  connectionStatus,
  health,
  onSelectStep,
  onRetryHealth,
}: NavbarProps) {
  const isReady = connectionStatus === 'ready' && Boolean(health?.model_loaded)
  const isOffline = connectionStatus === 'offline'

  const statusDotClass = isReady
    ? 'bg-accent-mint'
    : isOffline
      ? 'bg-accent-coral'
      : 'bg-primary animate-pulse'

  const statusLabel = isReady
    ? 'MODEL: YOLOv8s-Worldv2'
    : connectionStatus === 'loading_model'
      ? 'LOADING MODEL...'
      : isOffline
        ? 'BACKEND OFFLINE'
        : 'CONNECTING...'

  const statusTooltip = isReady && health
    ? `Active device: ${health.device.toUpperCase()} (${health.model})`
    : isOffline
      ? 'FastAPI backend is unreachable. Click to retry health check.'
      : 'Checking FastAPI backend health and model readiness...'

  const steps: { id: WorkflowStep; label: string; enabled: boolean }[] = [
    { id: 'setup', label: '01 SETUP', enabled: true },
    { id: 'studio', label: '02 STUDIO', enabled: canAccessStudio },
    { id: 'export', label: '03 EXPORT', enabled: canAccessExport },
  ]

  return (
    <header className="sticky top-0 z-40 h-[56px] shrink-0 w-full bg-surface-container border-b-2 border-outline px-4 md:px-6 flex items-center justify-between gap-4">
      {/* Left Zone: ONLY yellow square logo icon + bold Derivo wordmark */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => onSelectStep('setup')}
          className="inline-flex items-center gap-2 rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer"
        >
          <span className="w-8 h-8 rounded-[4px] bg-primary border-2 border-outline flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3 7V3H7M13 3H17V7M17 13V17H13M7 17H3V13"
                stroke="#09090B"
                strokeWidth="2.2"
                strokeLinecap="square"
              />
              <path
                d="M10 6V14M6 10H14"
                stroke="#09090B"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
          </span>
          <span className="font-headline text-[20px] font-bold leading-7 tracking-[-0.015em] text-on-surface">
            Derivo
          </span>
        </button>
      </div>

      {/* Center Zone: Connected 3-Step Neo-Brutalist Workflow Navigation Bar */}
      <nav
        aria-label="Workflow steps"
        className="inline-flex items-center rounded-[6px] border-2 border-outline overflow-hidden"
      >
        {steps.map((step, idx) => {
          const isActive = activeStep === step.id
          const hasRightDivider = idx < steps.length - 1
          const disabledReason =
            step.id === 'studio'
              ? 'Run auto-labeling first to unlock Studio'
              : step.id === 'export'
                ? 'Load a session first to unlock Export'
                : undefined

          return (
            <button
              key={step.id}
              type="button"
              disabled={!step.enabled}
              aria-current={isActive ? 'step' : undefined}
              title={!step.enabled ? disabledReason : undefined}
              onClick={() => {
                if (step.enabled) {
                  onSelectStep(step.id)
                }
              }}
              className={`px-3 md:px-4 py-1.5 font-mono text-[12px] leading-4 tracking-[0.02em] uppercase transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${
                hasRightDivider ? 'border-r-2 border-outline' : ''
              } ${
                isActive
                  ? 'bg-primary text-on-primary font-bold'
                  : step.enabled
                    ? 'bg-surface-container text-on-surface font-medium hover:bg-surface-container-high cursor-pointer'
                    : 'bg-surface-container-high text-on-surface-muted/70 font-medium cursor-not-allowed'
              }`}
            >
              {step.label}
            </button>
          )
        })}
      </nav>

      {/* Right Zone: Live Model Status Pill */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={isOffline && onRetryHealth ? onRetryHealth : undefined}
          title={statusTooltip}
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container border-2 border-outline ${
            isOffline && onRetryHealth
              ? 'hover:bg-surface-container-high cursor-pointer transition-colors duration-120 ease-out'
              : 'cursor-default'
          }`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full border border-outline shrink-0 ${statusDotClass}`}
            aria-hidden="true"
          />
          <span className="font-mono text-[12px] font-medium leading-4 tracking-[0.02em] text-on-surface uppercase whitespace-nowrap">
            {statusLabel}
          </span>
        </button>
      </div>
    </header>
  )
}
