import { useMemo } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { DetectionBox, ImageMetadata } from '../../types/derivo'
import { getClassColor } from '../../utils/colors'

interface AnalyticsTabProps {
  images: ImageMetadata[]
  filteredByImageId: Record<string, DetectionBox[]>
  activeClasses: string[]
  excludedImageSet: Set<string>
}

interface ClassBarDatum {
  classIndex: number
  name: string
  shortName: string
  count: number
  color: string
}

interface ChartTooltipProps {
  active?: boolean
  payload?: Array<{ payload: ClassBarDatum }>
}

function NeoBrutalistTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  const datum = payload[0].payload
  return (
    <div className="px-3 py-2 rounded-[4px] bg-surface-container border-2 border-outline shadow-[3px_3px_0px_#09090B] font-mono text-[11px] text-on-surface">
      <div className="flex items-center gap-1.5 font-bold">
        <span
          className="w-2.5 h-2.5 rounded-[2px] border border-outline shrink-0"
          style={{ backgroundColor: datum.color }}
        />
        <span>{datum.name}</span>
      </div>
      <div className="mt-0.5 text-on-surface-variant tabular-nums">
        {datum.count} {datum.count === 1 ? 'box' : 'boxes'}
      </div>
    </div>
  )
}

export default function AnalyticsTab({
  images,
  filteredByImageId,
  activeClasses,
  excludedImageSet,
}: AnalyticsTabProps) {
  const stats = useMemo(() => {
    let activeImages = 0
    let backgroundImages = 0
    let excludedImages = 0
    let totalBoxes = 0
    let aiCount = 0
    let manualCount = 0

    const countsByClass: Record<number, number> = {}
    for (let idx = 0; idx < activeClasses.length; idx += 1) {
      countsByClass[idx] = 0
    }

    for (const img of images) {
      if (excludedImageSet.has(img.id)) {
        excludedImages += 1
        continue
      }

      activeImages += 1
      const boxes = filteredByImageId[img.id] ?? []
      if (boxes.length === 0) {
        backgroundImages += 1
        continue
      }

      totalBoxes += boxes.length
      for (const box of boxes) {
        if (box.source === 'manual') {
          manualCount += 1
        } else {
          aiCount += 1
        }
        if (box.class_id >= 0 && box.class_id < activeClasses.length) {
          countsByClass[box.class_id] = (countsByClass[box.class_id] ?? 0) + 1
        }
      }
    }

    const chartData: ClassBarDatum[] = activeClasses.map((name, idx) => ({
      classIndex: idx,
      name,
      shortName: name.length > 10 ? `${name.slice(0, 9)}…` : name,
      count: countsByClass[idx] ?? 0,
      color: getClassColor(idx),
    }))

    const unlabeledClasses = chartData.filter((item) => item.count === 0).map((item) => item.name)
    const nonZeroCounts = chartData.filter((item) => item.count > 0).map((item) => item.count)
    const maxNonZero = nonZeroCounts.length > 0 ? Math.max(...nonZeroCounts) : 0
    const minNonZero = nonZeroCounts.length > 0 ? Math.min(...nonZeroCounts) : 0
    const imbalanceRatio = minNonZero > 0 ? maxNonZero / minNonZero : 0
    const isHighImbalance = nonZeroCounts.length >= 2 && imbalanceRatio > 3

    return {
      activeImages,
      backgroundImages,
      excludedImages,
      totalBoxes,
      aiCount,
      manualCount,
      chartData,
      unlabeledClasses,
      imbalanceRatio,
      isHighImbalance,
    }
  }, [activeClasses, excludedImageSet, filteredByImageId, images])

  const aiPercent = stats.totalBoxes > 0 ? Math.round((stats.aiCount / stats.totalBoxes) * 100) : 0
  const manualPercent = stats.totalBoxes > 0 ? 100 - aiPercent : 0

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4 bg-surface-container">
      {/* 2x2 Neo-Brutalist KPI Tiles */}
      <section aria-label="Dataset summary metrics" className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-[4px] bg-surface border-2 border-outline shadow-[2px_2px_0px_#09090B]">
          <div className="font-headline text-[20px] font-bold leading-6 text-on-surface tabular-nums">
            {stats.activeImages}
          </div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-on-surface-variant">
            ACTIVE IMAGES
          </div>
        </div>

        <div className="p-3 rounded-[4px] bg-surface border-2 border-outline shadow-[2px_2px_0px_#09090B]">
          <div className="font-headline text-[20px] font-bold leading-6 text-on-surface tabular-nums">
            {stats.totalBoxes}
          </div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-on-surface-variant">
            TOTAL BOXES
          </div>
        </div>

        <div className="p-3 rounded-[4px] bg-surface border-2 border-outline shadow-[2px_2px_0px_#09090B]">
          <div className="font-headline text-[20px] font-bold leading-6 text-on-surface tabular-nums">
            {stats.backgroundImages}
          </div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-on-surface-variant">
            BACKGROUND
          </div>
        </div>

        <div className="p-3 rounded-[4px] bg-surface border-2 border-outline shadow-[2px_2px_0px_#09090B]">
          <div className="font-headline text-[20px] font-bold leading-6 text-on-surface tabular-nums">
            {stats.excludedImages}
          </div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-on-surface-variant">
            EXCLUDED
          </div>
        </div>
      </section>

      {/* Source Breakdown Strip */}
      <section className="p-3 rounded-[4px] bg-surface border-2 border-outline flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold uppercase tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-on-surface">
            <span className="w-2.5 h-2.5 bg-accent-sky border border-outline shrink-0" />
            AI DETECTIONS: {stats.aiCount}
          </span>
          <span className="inline-flex items-center gap-1.5 text-on-surface">
            <span className="w-2.5 h-2.5 bg-primary border border-outline shrink-0" />
            MANUAL EDITS: {stats.manualCount}
          </span>
        </div>

        <div className="w-full h-3.5 rounded-[3px] bg-surface-container border-2 border-outline overflow-hidden flex">
          {stats.totalBoxes > 0 ? (
            <>
              {aiPercent > 0 ? (
                <div
                  style={{ width: `${aiPercent}%` }}
                  className="h-full bg-accent-sky border-r border-outline"
                  title={`AI Detections: ${aiPercent}%`}
                />
              ) : null}
              {manualPercent > 0 ? (
                <div
                  style={{ width: `${manualPercent}%` }}
                  className="h-full bg-primary"
                  title={`Manual Edits: ${manualPercent}%`}
                />
              ) : null}
            </>
          ) : (
            <div className="w-full h-full bg-surface-container-high" />
          )}
        </div>
      </section>

      {/* Class Distribution Recharts Bar Chart */}
      <section className="p-3 rounded-[4px] bg-surface border-2 border-outline flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-on-surface">
            CLASS DISTRIBUTION
          </h3>
          <span className="font-mono text-[10px] font-medium text-on-surface-muted uppercase">
            FILTERED
          </span>
        </div>

        {stats.chartData.length === 0 ? (
          <p className="font-mono text-[11px] text-on-surface-muted py-6 text-center">
            No classes defined yet.
          </p>
        ) : (
          <div className="w-full h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.chartData}
                margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
              >
                <XAxis
                  dataKey="shortName"
                  tick={{
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: 10,
                    fill: '#09090B',
                    fontWeight: 600,
                  }}
                  axisLine={{ stroke: '#09090B', strokeWidth: 2 }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: 10,
                    fill: '#3F3F46',
                  }}
                  axisLine={{ stroke: '#09090B', strokeWidth: 2 }}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(9, 9, 11, 0.08)' }}
                  content={<NeoBrutalistTooltip />}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 0, 0, 0]}
                  stroke="#09090B"
                  strokeWidth={2}
                  maxBarSize={42}
                >
                  {stats.chartData.map((entry) => (
                    <Cell key={`bar-cell-${entry.classIndex}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Class Balance Check Card */}
      <section className="p-3 rounded-[4px] bg-surface border-2 border-outline flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-on-surface">
            CLASS BALANCE CHECK
          </h3>
          {stats.unlabeledClasses.length > 0 ? (
            <span className="px-2 py-0.5 rounded-[3px] bg-accent-coral border border-outline font-mono text-[10px] font-bold uppercase text-on-accent-coral">
              UNLABELED CLASS
            </span>
          ) : stats.isHighImbalance ? (
            <span className="px-2 py-0.5 rounded-[3px] bg-primary border border-outline font-mono text-[10px] font-bold uppercase text-on-primary">
              HIGH IMBALANCE
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-[3px] bg-accent-mint border border-outline font-mono text-[10px] font-bold uppercase text-on-accent-mint">
              HEALTHY
            </span>
          )}
        </div>

        {stats.unlabeledClasses.length > 0 ? (
          <div className="flex items-start gap-2 font-body text-[12px] text-on-surface leading-4">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-on-surface" aria-hidden="true" />
            <p>
              Zero boxes detected for{' '}
              <span className="font-mono font-bold">
                {stats.unlabeledClasses.join(', ')}
              </span>
              . Lower Confidence or draw manual boxes before exporting.
            </p>
          </div>
        ) : stats.isHighImbalance ? (
          <div className="flex items-start gap-2 font-body text-[12px] text-on-surface leading-4">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-on-surface" aria-hidden="true" />
            <p>
              Class count spread is{' '}
              <span className="font-mono font-bold">
                {stats.imbalanceRatio.toFixed(1)}x
              </span>{' '}
              (&gt;3x threshold). Consider adding more labels for underrepresented classes.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2 font-body text-[12px] text-on-surface leading-4">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-on-surface" aria-hidden="true" />
            <p>
              All active classes are represented with a balanced label distribution ready for YOLO training.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
