import { useState } from 'react'
import { BarChart3, Check, Plus, Trash2, X } from 'lucide-react'
import type { DetectionBox } from '../../types/derivo'
import { getClassColor } from '../../utils/colors'

const MAX_CLASSES = 50

interface InspectorPanelProps {
  activeClasses: string[]
  activeDrawClassIndex: number
  classTotalCounts: Record<number, number>
  confidenceThreshold: number
  iouThreshold: number
  visibleBoxes: DetectionBox[]
  selectedBoxId: string | null
  onSelectDrawClass: (classIndex: number) => void
  onAddClass: (className: string) => string | null
  onConfidenceChange: (value: number) => void
  onIouChange: (value: number) => void
  onSelectBox: (boxId: string) => void
  onReassignBoxClass: (boxId: string, nextClassId: number) => void
  onDeleteBox: (boxId: string) => void
}

function sliderFillPercent(value: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, value))
  return Math.round(((clamped - min) / (max - min)) * 100)
}

export default function InspectorPanel({
  activeClasses,
  activeDrawClassIndex,
  classTotalCounts,
  confidenceThreshold,
  iouThreshold,
  visibleBoxes,
  selectedBoxId,
  onSelectDrawClass,
  onAddClass,
  onConfidenceChange,
  onIouChange,
  onSelectBox,
  onReassignBoxClass,
  onDeleteBox,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<'inspector' | 'analytics'>('inspector')
  const [isAddingClass, setIsAddingClass] = useState<boolean>(false)
  const [newClassText, setNewClassText] = useState<string>('')
  const [addClassError, setAddClassError] = useState<string | null>(null)

  const confPct = sliderFillPercent(confidenceThreshold, 0.05, 0.95)
  const iouPct = sliderFillPercent(iouThreshold, 0.05, 0.95)

  const selectedBox = visibleBoxes.find((box) => box.id === selectedBoxId) ?? null

  const handleSubmitNewClass = (event: React.FormEvent) => {
    event.preventDefault()
    const error = onAddClass(newClassText)
    if (error) {
      setAddClassError(error)
      return
    }
    setNewClassText('')
    setAddClassError(null)
    setIsAddingClass(false)
  }

  return (
    <aside
      aria-label="Studio Inspector Panel"
      className="w-[330px] shrink-0 bg-surface-container border-l-2 border-outline flex flex-col min-h-0"
    >
      {/* Top Connected 2-Tab Bar */}
      <div
        role="tablist"
        aria-label="Inspector views"
        className="grid grid-cols-2 border-b-2 border-outline shrink-0"
      >
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === 'inspector'}
          onClick={() => setActiveTab('inspector')}
          className={`py-2.5 border-r-2 border-outline font-mono text-[12px] font-bold uppercase tracking-[0.04em] transition-colors duration-120 ease-out cursor-pointer ${
            activeTab === 'inspector'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
          }`}
        >
          Inspector
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === 'analytics'}
          onClick={() => setActiveTab('analytics')}
          className={`py-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.04em] transition-colors duration-120 ease-out cursor-pointer ${
            activeTab === 'analytics'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
          }`}
        >
          Analytics
        </button>
      </div>

      {activeTab === 'inspector' ? (
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {/* Section 1 — CLASSES & PROMPTS */}
          <section className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[12px] font-bold tracking-[0.04em] text-on-surface uppercase">
                CLASSES &amp; PROMPTS
              </h2>
              <button
                type="button"
                disabled={activeClasses.length >= MAX_CLASSES}
                onClick={() => {
                  setIsAddingClass((prev) => !prev)
                  setAddClassError(null)
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-surface-container border-2 border-outline font-mono text-[11px] font-bold text-on-surface hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-120 ease-out cursor-pointer"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {isAddingClass ? (
              <form onSubmit={handleSubmitNewClass} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newClassText}
                    onChange={(event) => {
                      setNewClassText(event.target.value)
                      if (addClassError) setAddClassError(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setIsAddingClass(false)
                        setNewClassText('')
                        setAddClassError(null)
                      }
                    }}
                    placeholder="New class name..."
                    className="flex-1 min-w-0 px-2.5 py-1 rounded-[4px] bg-surface border-2 border-outline font-body text-[13px] font-medium text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:ring-2 focus:ring-ink"
                  />
                  <button
                    type="submit"
                    aria-label="Confirm add class"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-[4px] bg-primary border-2 border-outline text-on-primary hover:bg-primary-hover shrink-0 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancel add class"
                    onClick={() => {
                      setIsAddingClass(false)
                      setNewClassText('')
                      setAddClassError(null)
                    }}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-[4px] bg-surface-container border-2 border-outline text-on-surface hover:bg-surface-container-high shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {addClassError ? (
                  <span className="font-mono text-[11px] font-bold text-on-surface bg-accent-coral/40 px-2 py-0.5 rounded-[3px] border border-outline">
                    {addClassError}
                  </span>
                ) : null}
              </form>
            ) : null}

            <div className="flex flex-col gap-1.5">
              {activeClasses.map((className, index) => {
                const isDrawActive = index === activeDrawClassIndex
                const totalCount = classTotalCounts[index] ?? 0
                const shortcutLabel = index < 9 ? `[${index + 1}]` : '•'
                const canReassignSelected =
                  selectedBox !== null && selectedBox.class_id !== index

                return (
                  <div
                    key={`${className}-${index}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectDrawClass(index)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onSelectDrawClass(index)
                      }
                    }}
                    title={
                      selectedBox
                        ? `Click to set drawing class or use Assign / key ${index < 9 ? index + 1 : ''} to reassign selected box`
                        : `Set "${className}" as active drawing class`
                    }
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-[4px] border-2 border-outline transition-colors duration-120 ease-out cursor-pointer ${
                      isDrawActive
                        ? 'bg-[#FEF9C3] shadow-[2px_2px_0px_#09090B]'
                        : 'bg-surface hover:bg-surface-container-high'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-on-surface-variant shrink-0 w-6">
                        {shortcutLabel}
                      </span>
                      <span
                        className="w-3.5 h-3.5 rounded-[3px] border-[1.5px] border-outline shrink-0"
                        style={{ backgroundColor: getClassColor(index) }}
                        aria-hidden="true"
                      />
                      <span className="font-label text-[13px] font-semibold text-on-surface truncate">
                        {className}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {canReassignSelected && selectedBox ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            onReassignBoxClass(selectedBox.id, index)
                          }}
                          title={`Reassign selected box to "${className}"`}
                          className="px-1.5 py-0.5 rounded-[3px] bg-surface-container border border-outline font-mono text-[10px] font-bold uppercase text-on-surface hover:bg-primary transition-colors duration-120 ease-out cursor-pointer"
                        >
                          Set
                        </button>
                      ) : isDrawActive ? (
                        <span className="px-1.5 py-0.5 rounded-[3px] bg-ink text-on-ink font-mono text-[9px] font-bold uppercase">
                          DRAW
                        </span>
                      ) : null}
                      <span className="font-mono text-[12px] font-bold text-on-surface tabular-nums min-w-[20px] text-right">
                        {totalCount}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>

            {selectedBox ? (
              <p className="font-mono text-[10px] font-medium text-on-surface-muted">
                Tip: Press keys [1]–[9] or click &ldquo;Set&rdquo; to reassign the selected box.
              </p>
            ) : null}
          </section>

          {/* Section 2 — AI FILTER CONTROLS */}
          <section className="p-4 border-t-2 border-outline flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[12px] font-bold tracking-[0.04em] text-on-surface uppercase">
                AI FILTER CONTROLS
              </h2>
              <span className="px-2 py-0.5 rounded-[4px] bg-surface border border-outline font-mono text-[10px] font-bold text-on-surface-variant uppercase">
                CLIENT-SIDE
              </span>
            </div>

            {/* Confidence Threshold */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="studio-confidence-slider"
                  className="font-label text-[13px] font-semibold text-on-surface"
                >
                  Confidence Threshold
                </label>
                <span className="px-2 py-0.5 rounded-[4px] bg-surface border-2 border-outline font-mono text-[12px] font-bold text-on-surface tabular-nums">
                  {confidenceThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="studio-confidence-slider"
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={confidenceThreshold}
                onChange={(event) => onConfidenceChange(Number.parseFloat(event.target.value))}
                className="nb-slider"
                style={{
                  background: `linear-gradient(to right, #FACC15 0%, #FACC15 ${confPct}%, #09090B ${confPct}%, #09090B 100%)`,
                }}
              />
            </div>

            {/* IoU / NMS Threshold */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="studio-iou-slider"
                  className="font-label text-[13px] font-semibold text-on-surface"
                >
                  IoU / NMS Threshold
                </label>
                <span className="px-2 py-0.5 rounded-[4px] bg-surface border-2 border-outline font-mono text-[12px] font-bold text-on-surface tabular-nums">
                  {iouThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="studio-iou-slider"
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={iouThreshold}
                onChange={(event) => onIouChange(Number.parseFloat(event.target.value))}
                className="nb-slider"
                style={{
                  background: `linear-gradient(to right, #FACC15 0%, #FACC15 ${iouPct}%, #09090B ${iouPct}%, #09090B 100%)`,
                }}
              />
            </div>

            <p className="font-mono text-[10px] font-medium text-on-surface-muted">
              Instant client-side filtering. Manual boxes are never hidden.
            </p>
          </section>

          {/* Section 3 — OBJECTS IN FRAME (N) */}
          <section className="p-4 border-t-2 border-outline flex-1 flex flex-col gap-3">
            <h2 className="font-mono text-[12px] font-bold tracking-[0.04em] text-on-surface uppercase tabular-nums">
              OBJECTS IN FRAME ({visibleBoxes.length})
            </h2>

            {visibleBoxes.length === 0 ? (
              <div className="p-3.5 rounded-[4px] bg-surface border-2 border-dashed border-outline text-center">
                <p className="font-mono text-[11px] font-medium text-on-surface-variant">
                  No visible objects at current thresholds. Lower Confidence or press [B] to draw a manual box.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {visibleBoxes.map((box) => {
                  const isSelected = box.id === selectedBoxId
                  return (
                    <div
                      key={box.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectBox(box.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onSelectBox(box.id)
                        }
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-[4px] border-2 border-outline transition-colors duration-120 ease-out cursor-pointer ${
                        isSelected
                          ? 'bg-[#FEF9C3] shadow-[2px_2px_0px_#09090B]'
                          : 'bg-surface-container hover:bg-surface'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className="w-3.5 h-3.5 rounded-[3px] border-[1.5px] border-outline shrink-0"
                          style={{ backgroundColor: getClassColor(box.class_id) }}
                          aria-hidden="true"
                        />

                        {isSelected ? (
                          <select
                            aria-label="Reassign box class"
                            value={box.class_id}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => {
                              event.stopPropagation()
                              onReassignBoxClass(box.id, Number.parseInt(event.target.value, 10))
                            }}
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded-[3px] bg-surface-container border-[1.5px] border-outline font-label text-[12px] font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-ink cursor-pointer"
                          >
                            {activeClasses.map((clsName, idx) => (
                              <option key={`${clsName}-${idx}`} value={idx}>
                                {clsName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-label text-[13px] font-semibold text-on-surface truncate">
                            {box.class_name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {box.source === 'manual' ? (
                          <span className="px-1.5 py-0.5 rounded-[3px] bg-ink text-on-ink font-mono text-[10px] font-bold uppercase tracking-[0.04em]">
                            MANUAL
                          </span>
                        ) : (
                          <span className="font-mono text-[12px] font-bold text-on-surface tabular-nums">
                            {box.confidence.toFixed(2)}
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete ${box.class_name}`}
                          title="Delete Box (Del)"
                          onClick={(event) => {
                            event.stopPropagation()
                            onDeleteBox(box.id)
                          }}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-[4px] text-on-surface hover:bg-accent-coral hover:text-on-accent-coral transition-colors duration-120 ease-out cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Clean Neo-Brutalist Placeholder for Phase 6 Analytics Tab */
        <div className="flex-1 p-5 flex flex-col items-center justify-center text-center gap-4 bg-surface">
          <div className="w-full p-5 rounded-[6px] bg-surface-container border-2 border-outline shadow-[4px_4px_0px_#09090B] flex flex-col items-center gap-3">
            <span className="w-12 h-12 rounded-[6px] bg-accent-sky border-2 border-outline shadow-[2px_2px_0px_#09090B] flex items-center justify-center text-on-accent-sky">
              <BarChart3 className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <span className="font-mono text-[12px] font-bold uppercase text-on-surface">
                ANALYTICS • PHASE 6
              </span>
              <p className="font-body text-[13px] text-on-surface-variant leading-5">
                Interactive Recharts class balance charts, confidence histograms, and dataset readiness metrics will be enabled in Phase 6.
              </p>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}
