import {
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  SquareDashed,
  Trash2,
  Undo2,
} from 'lucide-react'

export type CanvasToolMode = 'select' | 'draw'

interface CanvasToolbarProps {
  toolMode: CanvasToolMode
  canUndo: boolean
  canRedo: boolean
  hasSelectedBox: boolean
  onSelectTool: (mode: CanvasToolMode) => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetView: () => void
  onUndo: () => void
  onRedo: () => void
  onDeleteSelected: () => void
}

export default function CanvasToolbar({
  toolMode,
  canUndo,
  canRedo,
  hasSelectedBox,
  onSelectTool,
  onZoomIn,
  onZoomOut,
  onResetView,
  onUndo,
  onRedo,
  onDeleteSelected,
}: CanvasToolbarProps) {
  return (
    <aside
      aria-label="Canvas tools"
      className="w-[60px] shrink-0 bg-surface-container border-r-2 border-outline py-3 flex flex-col items-center gap-2 select-none"
    >
      {/* Select / Edit Mode [V] */}
      <button
        type="button"
        aria-label="Select and Edit Mode (V)"
        aria-pressed={toolMode === 'select'}
        title="Select / Edit Mode (V)"
        onClick={() => onSelectTool('select')}
        className={`relative w-10 h-10 rounded-[6px] border-2 border-outline flex items-center justify-center transition-[background-color,transform,box-shadow] duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer ${
          toolMode === 'select'
            ? 'bg-primary text-on-primary shadow-[2px_2px_0px_#09090B]'
            : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
        }`}
      >
        <MousePointer2 className="w-[18px] h-[18px]" aria-hidden="true" />
        <span
          className={`absolute bottom-0.5 right-1 font-mono text-[9px] leading-none font-bold ${
            toolMode === 'select' ? 'text-on-primary' : 'text-on-surface-variant'
          }`}
          aria-hidden="true"
        >
          V
        </span>
      </button>

      {/* Draw Box Mode [B] */}
      <button
        type="button"
        aria-label="Draw Box Mode (B)"
        aria-pressed={toolMode === 'draw'}
        title="Draw Box Mode (B)"
        onClick={() => onSelectTool('draw')}
        className={`relative w-10 h-10 rounded-[6px] border-2 border-outline flex items-center justify-center transition-[background-color,transform,box-shadow] duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer ${
          toolMode === 'draw'
            ? 'bg-primary text-on-primary shadow-[2px_2px_0px_#09090B]'
            : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
        }`}
      >
        <SquareDashed className="w-[18px] h-[18px]" aria-hidden="true" />
        <span
          className={`absolute bottom-0.5 right-1 font-mono text-[9px] leading-none font-bold ${
            toolMode === 'draw' ? 'text-on-primary' : 'text-on-surface-variant'
          }`}
          aria-hidden="true"
        >
          B
        </span>
      </button>

      <div className="w-8 border-t-2 border-outline my-1" aria-hidden="true" />

      {/* Zoom In */}
      <button
        type="button"
        aria-label="Zoom In"
        title="Zoom In"
        onClick={onZoomIn}
        className="w-10 h-10 rounded-[6px] bg-surface-container text-on-surface border-2 border-outline hover:bg-surface-container-high active:translate-x-[1px] active:translate-y-[1px] flex items-center justify-center transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer"
      >
        <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>

      {/* Zoom Out */}
      <button
        type="button"
        aria-label="Zoom Out"
        title="Zoom Out"
        onClick={onZoomOut}
        className="w-10 h-10 rounded-[6px] bg-surface-container text-on-surface border-2 border-outline hover:bg-surface-container-high active:translate-x-[1px] active:translate-y-[1px] flex items-center justify-center transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer"
      >
        <Minus className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>

      {/* Reset View */}
      <button
        type="button"
        aria-label="Reset View"
        title="Reset View (Fit Image)"
        onClick={onResetView}
        className="w-10 h-10 rounded-[6px] bg-surface-container text-on-surface border-2 border-outline hover:bg-surface-container-high active:translate-x-[1px] active:translate-y-[1px] flex items-center justify-center transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer"
      >
        <Maximize2 className="w-[17px] h-[17px]" aria-hidden="true" />
      </button>

      <div className="w-8 border-t-2 border-outline my-1" aria-hidden="true" />

      {/* Undo */}
      <button
        type="button"
        aria-label="Undo (Ctrl+Z)"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={onUndo}
        className={`w-10 h-10 rounded-[6px] border-2 border-outline flex items-center justify-center transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
          canUndo
            ? 'bg-surface-container text-on-surface hover:bg-surface-container-high cursor-pointer'
            : 'bg-surface-container-high text-on-surface-muted/50 cursor-not-allowed'
        }`}
      >
        <Undo2 className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>

      {/* Redo */}
      <button
        type="button"
        aria-label="Redo (Ctrl+Y / Ctrl+Shift+Z)"
        title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
        disabled={!canRedo}
        onClick={onRedo}
        className={`w-10 h-10 rounded-[6px] border-2 border-outline flex items-center justify-center transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
          canRedo
            ? 'bg-surface-container text-on-surface hover:bg-surface-container-high cursor-pointer'
            : 'bg-surface-container-high text-on-surface-muted/50 cursor-not-allowed'
        }`}
      >
        <Redo2 className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>

      {/* Delete Selected Box */}
      <button
        type="button"
        aria-label="Delete Box (Del)"
        title="Delete Box (Del)"
        disabled={!hasSelectedBox}
        onClick={onDeleteSelected}
        className={`w-10 h-10 rounded-[6px] border-2 flex items-center justify-center transition-colors duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
          hasSelectedBox
            ? 'bg-surface-container text-on-surface border-accent-coral hover:bg-accent-coral hover:text-on-accent-coral hover:border-outline cursor-pointer'
            : 'bg-surface-container-high text-on-surface-muted/50 border-outline/40 cursor-not-allowed'
        }`}
      >
        <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>
    </aside>
  )
}
