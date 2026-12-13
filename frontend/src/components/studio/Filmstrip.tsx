import { useEffect, useRef } from 'react'
import type { ImageMetadata } from '../../types/derivo'

interface FilmstripProps {
  images: ImageMetadata[]
  activeIndex: number
  filteredCountsByImageId: Record<string, number>
  excludedImageSet: Set<string>
  onSelectIndex: (index: number) => void
}

export default function Filmstrip({
  images,
  activeIndex,
  filteredCountsByImageId,
  excludedImageSet,
  onSelectIndex,
}: FilmstripProps) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    const activeButton = itemRefs.current[activeIndex]
    if (activeButton) {
      activeButton.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      })
    }
  }, [activeIndex])

  return (
    <section
      aria-label="Image filmstrip"
      className="h-[92px] shrink-0 w-full bg-surface-container border-t-2 border-outline px-4 flex items-center gap-3 overflow-x-auto"
    >
      {images.map((image, idx) => {
        const isActive = idx === activeIndex
        const isExcluded = excludedImageSet.has(image.id)
        const boxCount = filteredCountsByImageId[image.id] ?? 0
        const indexBadge = String(idx + 1).padStart(2, '0')

        return (
          <button
            key={image.id}
            ref={(el) => {
              itemRefs.current[idx] = el
            }}
            type="button"
            onClick={() => onSelectIndex(idx)}
            aria-current={isActive ? 'true' : undefined}
            title={`${image.filename} (${boxCount} boxes${isExcluded ? ', excluded' : ''})`}
            className={`relative shrink-0 w-[108px] h-[64px] rounded-[4px] overflow-hidden bg-surface-container-high transition-[transform,box-shadow,border-color] duration-120 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink cursor-pointer ${
              isActive
                ? 'border-[3px] border-outline shadow-[3px_3px_0px_#09090B]'
                : 'border-2 border-outline hover:translate-y-[-1px]'
            }`}
          >
            <img
              src={image.url}
              alt={image.filename}
              loading="lazy"
              className={`w-full h-full object-cover block ${
                isExcluded ? 'opacity-40 grayscale' : ''
              }`}
            />

            {/* Top-left 2-digit index badge */}
            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-[3px] bg-ink text-on-ink font-mono text-[10px] leading-none font-bold tabular-nums">
              {indexBadge}
            </span>

            {/* Top-right filtered box-count badge */}
            <span
              className={`absolute top-1 right-1 px-1.5 py-0.5 rounded-[3px] border border-outline font-mono text-[10px] leading-none font-bold tabular-nums ${
                boxCount > 0
                  ? 'bg-accent-mint text-on-accent-mint'
                  : 'bg-surface-container text-on-surface-muted'
              }`}
            >
              {boxCount}
            </span>

            {/* Excluded overlay badge */}
            {isExcluded ? (
              <span className="absolute inset-x-1 top-1/2 -translate-y-1/2 py-0.5 rounded-[3px] bg-accent-coral border border-outline font-mono text-[9px] leading-none font-bold uppercase text-on-accent-coral text-center tracking-[0.04em]">
                EXCLUDED
              </span>
            ) : null}

            {/* Active bottom Vibrant Yellow highlight bar */}
            {isActive ? (
              <span
                className="absolute inset-x-0 bottom-0 h-[5px] bg-primary border-t border-outline"
                aria-hidden="true"
              />
            ) : null}
          </button>
        )
      })}
    </section>
  )
}
