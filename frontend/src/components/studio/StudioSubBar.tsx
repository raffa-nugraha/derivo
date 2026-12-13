import {
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  RefreshCw,
} from 'lucide-react'

interface StudioSubBarProps {
  sessionName: string
  activeFilename: string
  activeIndex: number
  totalImages: number
  isExcluded: boolean
  canRerunAi: boolean
  isProcessing: boolean
  onPrevImage: () => void
  onNextImage: () => void
  onToggleExclude: () => void
  onRerunAi: () => void
  onExportClick: () => void
}

export default function StudioSubBar({
  sessionName,
  activeFilename,
  activeIndex,
  totalImages,
  isExcluded,
  canRerunAi,
  isProcessing,
  onPrevImage,
  onNextImage,
  onToggleExclude,
  onRerunAi,
  onExportClick,
}: StudioSubBarProps) {
  const formattedSessionTag = sessionName
    .replace(/^Sample:\s*/i, '')
    .trim()
    .toUpperCase()

  const canGoPrev = activeIndex > 0
  const canGoNext = activeIndex < totalImages - 1

  return (
    <div className="h-[48px] shrink-0 w-full bg-surface-container border-b-2 border-outline px-4 md:px-5 flex items-center justify-between gap-3">
      {/* Left: Session tag + active image filename */}
      <div className="flex items-center gap-3 min-w-0 max-w-[32%]">
        <span
          title={sessionName}
          className="font-mono text-[12px] font-bold tracking-[0.02em] text-on-surface uppercase truncate"
        >
          SESSION: {formattedSessionTag}
        </span>
        <div className="h-4 border-l-2 border-outline shrink-0" aria-hidden="true" />
        <span
          title={activeFilename}
          className="font-mono text-[12px] font-medium text-on-surface-variant truncate"
        >
          {activeFilename}
        </span>
      </div>

      {/* Center: Connected Image Navigator + Exclude Toggle */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="inline-flex items-center rounded-[6px] border-2 border-outline bg-surface-container overflow-hidden">
          <button
            type="button"
            disabled={!canGoPrev}
            onClick={onPrevImage}
            aria-label="Previous image"
            title="Previous image (A or Left Arrow)"
            className={`inline-flex items-center gap-1 px-2.5 py-1 border-r-2 border-outline font-mono text-[12px] font-medium transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${
              canGoPrev
                ? 'bg-surface-container text-on-surface hover:bg-surface-container-high cursor-pointer'
                : 'bg-surface-container-high text-on-surface-muted/60 cursor-not-allowed'
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>[A]</span>
          </button>

          <span className="px-3.5 py-1 font-mono text-[12px] font-bold text-on-surface tabular-nums uppercase whitespace-nowrap">
            IMAGE {activeIndex + 1} / {totalImages}
          </span>

          <button
            type="button"
            disabled={!canGoNext}
            onClick={onNextImage}
            aria-label="Next image"
            title="Next image (D or Right Arrow)"
            className={`inline-flex items-center gap-1 px-2.5 py-1 border-l-2 border-outline font-mono text-[12px] font-medium transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${
              canGoNext
                ? 'bg-surface-container text-on-surface hover:bg-surface-container-high cursor-pointer'
                : 'bg-surface-container-high text-on-surface-muted/60 cursor-not-allowed'
            }`}
          >
            <span>[D]</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          aria-pressed={isExcluded}
          onClick={onToggleExclude}
          title={
            isExcluded
              ? 'Restore image to dataset export'
              : 'Exclude image from dataset export'
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] border-2 border-outline font-label text-[13px] font-semibold leading-[18px] transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer ${
            isExcluded
              ? 'bg-accent-coral text-on-accent-coral shadow-[2px_2px_0px_#09090B]'
              : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
          }`}
        >
          <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">
            {isExcluded ? 'Excluded' : 'Exclude Image'}
          </span>
        </button>
      </div>

      {/* Right: Re-run AI + Export Dataset (.zip) */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          disabled={!canRerunAi || isProcessing}
          onClick={onRerunAi}
          title={
            canRerunAi
              ? 'Re-run YOLOv8s-Worldv2 with current classes (preserves manual boxes)'
              : 'Ensure backend is online and at least one class is defined'
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] border-2 border-outline font-label text-[13px] font-semibold leading-[18px] transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
            canRerunAi && !isProcessing
              ? 'bg-surface-container text-on-surface hover:bg-surface-container-high cursor-pointer'
              : 'bg-surface-container-high text-on-surface-muted cursor-not-allowed'
          }`}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 shrink-0 ${isProcessing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className="whitespace-nowrap">Re-run AI</span>
        </button>

        <button
          type="button"
          onClick={onExportClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-[6px] bg-primary text-on-primary border-2 border-outline shadow-[3px_3px_0px_#09090B] font-label text-[13px] font-bold leading-[18px] hover:bg-primary-hover active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#09090B] transition-[background-color,transform,box-shadow] duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">Export Dataset (.zip)</span>
        </button>
      </div>
    </div>
  )
}
