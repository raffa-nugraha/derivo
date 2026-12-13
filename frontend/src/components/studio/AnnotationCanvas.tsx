import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import type Konva from 'konva'
import { Group, Image as KonvaImage, Layer, Rect, Stage, Text, Transformer } from 'react-konva'
import { EyeOff } from 'lucide-react'
import type { DetectionBox, ImageMetadata } from '../../types/derivo'
import { getClassColor } from '../../utils/colors'
import { clampBBox, type BBox } from '../../utils/nms'
import type { CanvasToolMode } from './CanvasToolbar'

const MIN_ZOOM = 0.2
const MAX_ZOOM = 8.0
const MIN_BOX_SIZE_PX = 4

export interface AnnotationCanvasHandle {
  zoomIn: () => void
  zoomOut: () => void
  resetView: () => void
}

interface AnnotationCanvasProps {
  image: ImageMetadata
  boxes: DetectionBox[]
  selectedBoxId: string | null
  toolMode: CanvasToolMode
  activeDrawClassIndex: number
  activeDrawClassName: string
  isExcluded: boolean
  onSelectBox: (boxId: string | null) => void
  onUpdateBoxBBox: (boxId: string, nextBBox: BBox) => void
  onCreateBox: (bbox: BBox) => void
}

interface ViewTransform {
  x: number
  y: number
  scale: number
}

interface CustomViewState extends ViewTransform {
  imageId: string
}

interface DraftBoxState {
  startX: number
  startY: number
  currentX: number
  currentY: number
}

interface LiveBoxRect {
  id: string
  x: number
  y: number
  width: number
  height: number
}

function clampScale(scale: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale))
}

function computeFitView(
  stageWidth: number,
  stageHeight: number,
  imgWidth: number,
  imgHeight: number,
): ViewTransform {
  if (stageWidth <= 0 || stageHeight <= 0 || imgWidth <= 0 || imgHeight <= 0) {
    return { x: 0, y: 0, scale: 1 }
  }
  const padX = Math.min(44, stageWidth * 0.08)
  const padY = Math.min(44, stageHeight * 0.08)
  const availW = Math.max(40, stageWidth - padX * 2)
  const availH = Math.max(40, stageHeight - padY * 2)
  const rawScale = Math.min(availW / imgWidth, availH / imgHeight)
  const scale = clampScale(rawScale)
  const x = (stageWidth - imgWidth * scale) / 2
  const y = (stageHeight - imgHeight * scale) / 2
  return { x, y, scale }
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '')
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

const AnnotationCanvas = forwardRef<AnnotationCanvasHandle, AnnotationCanvasProps>(
  function AnnotationCanvas(
    {
      image,
      boxes,
      selectedBoxId,
      toolMode,
      activeDrawClassIndex,
      activeDrawClassName,
      isExcluded,
      onSelectBox,
      onUpdateBoxBBox,
      onCreateBox,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const stageRef = useRef<Konva.Stage | null>(null)
    const transformerRef = useRef<Konva.Transformer | null>(null)
    const boxNodeMapRef = useRef<Map<string, Konva.Rect>>(new Map())

    const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
      width: 800,
      height: 540,
    })
    const [loadedImageState, setLoadedImageState] = useState<{
      url: string
      element: HTMLImageElement
    } | null>(null)
    const [customView, setCustomView] = useState<CustomViewState | null>(null)
    const [hoveredBoxId, setHoveredBoxId] = useState<string | null>(null)
    const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false)
    const [isPanning, setIsPanning] = useState<boolean>(false)
    const [draftBox, setDraftBox] = useState<DraftBoxState | null>(null)
    const [liveBoxRect, setLiveBoxRect] = useState<LiveBoxRect | null>(null)

    const panOriginRef = useRef<{
      pointerX: number
      pointerY: number
      viewX: number
      viewY: number
    } | null>(null)

    // Measure container dynamically via ResizeObserver
    useEffect(() => {
      const container = containerRef.current
      if (!container) return

      const updateSize = () => {
        setStageSize({
          width: Math.max(100, Math.floor(container.clientWidth)),
          height: Math.max(100, Math.floor(container.clientHeight)),
        })
      }

      updateSize()
      const observer = new ResizeObserver(updateSize)
      observer.observe(container)
      return () => observer.disconnect()
    }, [])

    // Load active image with crossOrigin="anonymous"
    useEffect(() => {
      let cancelled = false
      const img = new window.Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        if (!cancelled) {
          setLoadedImageState({ url: image.url, element: img })
        }
      }
      img.src = image.url
      return () => {
        cancelled = true
      }
    }, [image.url])

    const loadedImage =
      loadedImageState && loadedImageState.url === image.url ? loadedImageState.element : null

    // Track Space key for temporary pan mode
    useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.code === 'Space' && !isEditableElement(document.activeElement)) {
          event.preventDefault()
          setIsSpacePressed(true)
        }
      }
      const handleKeyUp = (event: KeyboardEvent) => {
        if (event.code === 'Space') {
          setIsSpacePressed(false)
          setIsPanning(false)
          panOriginRef.current = null
        }
      }
      const handleBlur = () => {
        setIsSpacePressed(false)
        setIsPanning(false)
        panOriginRef.current = null
      }
      window.addEventListener('keydown', handleKeyDown)
      window.addEventListener('keyup', handleKeyUp)
      window.addEventListener('blur', handleBlur)
      return () => {
        window.removeEventListener('keydown', handleKeyDown)
        window.removeEventListener('keyup', handleKeyUp)
        window.removeEventListener('blur', handleBlur)
      }
    }, [])

    const fitView = useMemo(
      () => computeFitView(stageSize.width, stageSize.height, image.width, image.height),
      [image.height, image.width, stageSize.height, stageSize.width],
    )

    const view: ViewTransform = useMemo(() => {
      if (customView && customView.imageId === image.id) {
        return { x: customView.x, y: customView.y, scale: customView.scale }
      }
      return fitView
    }, [customView, fitView, image.id])

    const zoomAroundPoint = useCallback(
      (anchorX: number, anchorY: number, factor: number) => {
        const nextScale = clampScale(view.scale * factor)
        const pointX = (anchorX - view.x) / view.scale
        const pointY = (anchorY - view.y) / view.scale
        setCustomView({
          imageId: image.id,
          scale: nextScale,
          x: anchorX - pointX * nextScale,
          y: anchorY - pointY * nextScale,
        })
      },
      [image.id, view.scale, view.x, view.y],
    )

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => zoomAroundPoint(stageSize.width / 2, stageSize.height / 2, 1.25),
        zoomOut: () => zoomAroundPoint(stageSize.width / 2, stageSize.height / 2, 1 / 1.25),
        resetView: () => setCustomView(null),
      }),
      [stageSize.height, stageSize.width, zoomAroundPoint],
    )

    // Attach Konva Transformer to the currently selected box Rect node
    useEffect(() => {
      const transformer = transformerRef.current
      if (!transformer) return

      if (toolMode === 'select' && selectedBoxId) {
        const targetNode = boxNodeMapRef.current.get(selectedBoxId)
        if (targetNode) {
          transformer.nodes([targetNode])
          transformer.getLayer()?.batchDraw()
          return
        }
      }

      transformer.nodes([])
      transformer.getLayer()?.batchDraw()
    }, [boxes, selectedBoxId, toolMode, view.scale])

    const toImageCoords = useCallback(
      (stageX: number, stageY: number): { x: number; y: number } => ({
        x: Math.max(0, Math.min(image.width, (stageX - view.x) / view.scale)),
        y: Math.max(0, Math.min(image.height, (stageY - view.y) / view.scale)),
      }),
      [image.height, image.width, view.scale, view.x, view.y],
    )

    const handleWheel = (event: Konva.KonvaEventObject<WheelEvent>) => {
      event.evt.preventDefault()
      const stage = stageRef.current
      if (!stage) return
      const pointer = stage.getPointerPosition()
      if (!pointer) return

      const factor = event.evt.deltaY < 0 ? 1.12 : 1 / 1.12
      zoomAroundPoint(pointer.x, pointer.y, factor)
    }

    const handleStageMouseDown = (event: Konva.KonvaEventObject<MouseEvent>) => {
      const stage = stageRef.current
      if (!stage) return
      const pointer = stage.getPointerPosition()
      if (!pointer) return

      // Middle-mouse drag or Space + left-click drag pans viewport
      if (event.evt.button === 1 || (isSpacePressed && event.evt.button === 0)) {
        event.evt.preventDefault()
        setIsPanning(true)
        panOriginRef.current = {
          pointerX: pointer.x,
          pointerY: pointer.y,
          viewX: view.x,
          viewY: view.y,
        }
        return
      }

      if (event.evt.button !== 0) return

      if (toolMode === 'draw') {
        const imgPt = toImageCoords(pointer.x, pointer.y)
        onSelectBox(null)
        setDraftBox({
          startX: imgPt.x,
          startY: imgPt.y,
          currentX: imgPt.x,
          currentY: imgPt.y,
        })
        return
      }

      // In Select mode, clicking empty canvas or background image clears selection
      const targetName = event.target.name()
      if (event.target === stage || targetName === 'canvas-bg-image' || targetName === 'canvas-frame') {
        onSelectBox(null)
      }
    }

    const handleStageMouseMove = () => {
      const stage = stageRef.current
      if (!stage) return
      const pointer = stage.getPointerPosition()
      if (!pointer) return

      if (isPanning && panOriginRef.current) {
        const dx = pointer.x - panOriginRef.current.pointerX
        const dy = pointer.y - panOriginRef.current.pointerY
        setCustomView({
          imageId: image.id,
          scale: view.scale,
          x: panOriginRef.current.viewX + dx,
          y: panOriginRef.current.viewY + dy,
        })
        return
      }

      if (draftBox) {
        const imgPt = toImageCoords(pointer.x, pointer.y)
        setDraftBox((prev) =>
          prev
            ? {
                ...prev,
                currentX: imgPt.x,
                currentY: imgPt.y,
              }
            : null,
        )
      }
    }

    const finalizeDraftBox = useCallback(() => {
      if (!draftBox) return
      const clamped = clampBBox(
        [draftBox.startX, draftBox.startY, draftBox.currentX, draftBox.currentY],
        image.width,
        image.height,
      )
      setDraftBox(null)

      const width = clamped[2] - clamped[0]
      const height = clamped[3] - clamped[1]
      if (width >= MIN_BOX_SIZE_PX && height >= MIN_BOX_SIZE_PX) {
        onCreateBox(clamped)
      }
    }, [draftBox, image.height, image.width, onCreateBox])

    const handleStageMouseUp = () => {
      if (isPanning) {
        setIsPanning(false)
        panOriginRef.current = null
        return
      }

      if (draftBox) {
        finalizeDraftBox()
      }
    }

    // Also finish panning/drawing if user releases mouse outside the canvas
    useEffect(() => {
      if (!isPanning && !draftBox) return
      const handleWindowMouseUp = () => {
        if (isPanning) {
          setIsPanning(false)
          panOriginRef.current = null
        }
        if (draftBox) {
          finalizeDraftBox()
        }
      }
      window.addEventListener('mouseup', handleWindowMouseUp)
      return () => window.removeEventListener('mouseup', handleWindowMouseUp)
    }, [draftBox, finalizeDraftBox, isPanning])

    const invScale = 1 / view.scale
    const drawColor = getClassColor(activeDrawClassIndex)
    const zoomPercent = Math.round(view.scale * 100)

    const cursorClass = isPanning
      ? 'cursor-grabbing'
      : isSpacePressed
        ? 'cursor-grab'
        : toolMode === 'draw'
          ? 'cursor-crosshair'
          : 'cursor-default'

    return (
      <div
        ref={containerRef}
        className={`flex-1 min-h-0 w-full bg-surface arch-grid-bg relative overflow-hidden select-none ${cursorClass}`}
      >
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          onWheel={handleWheel}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
        >
          <Layer>
            <Group x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}>
              {/* Neo-Brutalist hard offset shadow + frame behind image */}
              <Rect
                name="canvas-frame"
                x={4 * invScale}
                y={4 * invScale}
                width={image.width}
                height={image.height}
                fill="#09090B"
                listening={false}
              />
              <Rect
                name="canvas-frame"
                x={0}
                y={0}
                width={image.width}
                height={image.height}
                fill="#18181B"
                stroke="#09090B"
                strokeWidth={2 * invScale}
              />

              {/* Active Image */}
              {loadedImage ? (
                <KonvaImage
                  name="canvas-bg-image"
                  image={loadedImage}
                  x={0}
                  y={0}
                  width={image.width}
                  height={image.height}
                  opacity={isExcluded ? 0.55 : 1}
                />
              ) : null}

              {/* Bounding Boxes in exact original image pixel coordinates */}
              {boxes.map((box) => {
                const isSelected = box.id === selectedBoxId
                const isHovered = box.id === hoveredBoxId
                const boxColor = getClassColor(box.class_id)
                const [bx1, by1, bx2, by2] = box.bbox
                const boxW = Math.max(MIN_BOX_SIZE_PX, bx2 - bx1)
                const boxH = Math.max(MIN_BOX_SIZE_PX, by2 - by1)

                const displayRect =
                  liveBoxRect && liveBoxRect.id === box.id
                    ? liveBoxRect
                    : { id: box.id, x: bx1, y: by1, width: boxW, height: boxH }

                const labelText =
                  box.source === 'manual'
                    ? `${box.class_name} MANUAL`
                    : `${box.class_name} ${box.confidence.toFixed(2)}`
                const fontSize = 11 * invScale
                const padX = 6 * invScale
                const padY = 3 * invScale
                const tagHeight = fontSize + padY * 2
                const tagWidth = Math.max(40 * invScale, labelText.length * 6.8 * invScale + padX * 2)
                const tagY =
                  displayRect.y - tagHeight - 1 * invScale >= 0
                    ? displayRect.y - tagHeight
                    : displayRect.y

                return (
                  <Group key={box.id}>
                    <Rect
                      ref={(node) => {
                        if (node) {
                          boxNodeMapRef.current.set(box.id, node)
                        } else {
                          boxNodeMapRef.current.delete(box.id)
                        }
                      }}
                      x={bx1}
                      y={by1}
                      width={boxW}
                      height={boxH}
                      stroke={boxColor}
                      strokeWidth={(isSelected ? 3 : 2.5) * invScale}
                      fill={
                        isSelected
                          ? hexToRgba(boxColor, 0.16)
                          : isHovered
                            ? hexToRgba(boxColor, 0.1)
                            : 'rgba(0,0,0,0)'
                      }
                      draggable={toolMode === 'select' && !isSpacePressed && !isPanning}
                      listening={toolMode === 'select' && !isSpacePressed}
                      dragBoundFunc={(pos) => {
                        const minX = view.x
                        const minY = view.y
                        const maxX = view.x + Math.max(0, image.width - boxW) * view.scale
                        const maxY = view.y + Math.max(0, image.height - boxH) * view.scale
                        return {
                          x: Math.max(minX, Math.min(maxX, pos.x)),
                          y: Math.max(minY, Math.min(maxY, pos.y)),
                        }
                      }}
                      onMouseEnter={() => {
                        if (toolMode === 'select') setHoveredBoxId(box.id)
                      }}
                      onMouseLeave={() => {
                        setHoveredBoxId((prev) => (prev === box.id ? null : prev))
                      }}
                      onMouseDown={(evt) => {
                        if (toolMode === 'select' && evt.evt.button === 0 && !isSpacePressed) {
                          evt.cancelBubble = true
                          onSelectBox(box.id)
                        }
                      }}
                      onDragStart={() => {
                        onSelectBox(box.id)
                      }}
                      onDragMove={(evt) => {
                        const node = evt.target as Konva.Rect
                        setLiveBoxRect({
                          id: box.id,
                          x: node.x(),
                          y: node.y(),
                          width: node.width(),
                          height: node.height(),
                        })
                      }}
                      onDragEnd={(evt) => {
                        const node = evt.target as Konva.Rect
                        const clamped = clampBBox(
                          [node.x(), node.y(), node.x() + node.width(), node.y() + node.height()],
                          image.width,
                          image.height,
                        )
                        node.x(clamped[0])
                        node.y(clamped[1])
                        setLiveBoxRect(null)

                        const moved =
                          Math.abs(clamped[0] - bx1) > 0.01 ||
                          Math.abs(clamped[1] - by1) > 0.01
                        if (moved) {
                          onUpdateBoxBBox(box.id, clamped)
                        }
                      }}
                      onTransform={(evt) => {
                        const node = evt.target as Konva.Rect
                        const nextW = Math.max(MIN_BOX_SIZE_PX, node.width() * node.scaleX())
                        const nextH = Math.max(MIN_BOX_SIZE_PX, node.height() * node.scaleY())
                        setLiveBoxRect({
                          id: box.id,
                          x: node.x(),
                          y: node.y(),
                          width: nextW,
                          height: nextH,
                        })
                      }}
                      onTransformEnd={(evt) => {
                        const node = evt.target as Konva.Rect
                        const scaleX = node.scaleX()
                        const scaleY = node.scaleY()
                        const nextW = Math.max(MIN_BOX_SIZE_PX, node.width() * scaleX)
                        const nextH = Math.max(MIN_BOX_SIZE_PX, node.height() * scaleY)
                        const rawX = node.x()
                        const rawY = node.y()

                        node.scaleX(1)
                        node.scaleY(1)

                        const clamped = clampBBox(
                          [rawX, rawY, rawX + nextW, rawY + nextH],
                          image.width,
                          image.height,
                        )
                        node.x(clamped[0])
                        node.y(clamped[1])
                        node.width(Math.max(MIN_BOX_SIZE_PX, clamped[2] - clamped[0]))
                        node.height(Math.max(MIN_BOX_SIZE_PX, clamped[3] - clamped[1]))
                        setLiveBoxRect(null)
                        onUpdateBoxBBox(box.id, clamped)
                      }}
                    />

                    {/* Top-left Solid Monospace Label Tag */}
                    <Group
                      x={displayRect.x}
                      y={tagY}
                      listening={toolMode === 'select' && !isSpacePressed}
                      onMouseDown={(evt) => {
                        if (toolMode === 'select' && evt.evt.button === 0 && !isSpacePressed) {
                          evt.cancelBubble = true
                          onSelectBox(box.id)
                        }
                      }}
                    >
                      <Rect
                        x={0}
                        y={0}
                        width={tagWidth}
                        height={tagHeight}
                        fill={boxColor}
                        stroke="#09090B"
                        strokeWidth={1.5 * invScale}
                      />
                      <Text
                        x={padX}
                        y={padY}
                        text={labelText}
                        fontFamily='"JetBrains Mono", monospace'
                        fontStyle="700"
                        fontSize={fontSize}
                        fill="#09090B"
                        listening={false}
                      />
                    </Group>
                  </Group>
                )
              })}

              {/* Live Dashed Preview Rectangle while drawing */}
              {draftBox ? (
                <Group listening={false}>
                  <Rect
                    x={Math.min(draftBox.startX, draftBox.currentX)}
                    y={Math.min(draftBox.startY, draftBox.currentY)}
                    width={Math.abs(draftBox.currentX - draftBox.startX)}
                    height={Math.abs(draftBox.currentY - draftBox.startY)}
                    stroke={drawColor}
                    strokeWidth={2.5 * invScale}
                    dash={[6 * invScale, 4 * invScale]}
                    fill={hexToRgba(drawColor, 0.16)}
                  />
                  <Text
                    x={Math.min(draftBox.startX, draftBox.currentX)}
                    y={Math.max(0, Math.min(draftBox.startY, draftBox.currentY) - 18 * invScale)}
                    text={activeDrawClassName}
                    fontFamily='"JetBrains Mono", monospace'
                    fontStyle="700"
                    fontSize={11 * invScale}
                    fill="#09090B"
                    padding={2 * invScale}
                  />
                </Group>
              ) : null}

              {/* Konva Transformer for Selected Box (8 crisp Neo-Brutalist square anchors) */}
              <Transformer
                ref={transformerRef}
                rotateEnabled={false}
                keepRatio={false}
                flipEnabled={false}
                enabledAnchors={[
                  'top-left',
                  'top-center',
                  'top-right',
                  'middle-left',
                  'middle-right',
                  'bottom-left',
                  'bottom-center',
                  'bottom-right',
                ]}
                anchorSize={10}
                anchorFill="#FFFFFF"
                anchorStroke="#09090B"
                anchorStrokeWidth={2}
                anchorCornerRadius={0}
                borderStroke="#09090B"
                borderStrokeWidth={1.5}
                boundBoxFunc={(oldBox, newBox) => {
                  const minStageSize = MIN_BOX_SIZE_PX * view.scale
                  if (newBox.width < minStageSize || newBox.height < minStageSize) {
                    return oldBox
                  }
                  return newBox
                }}
              />
            </Group>
          </Layer>
        </Stage>

        {/* Excluded Image Banner Overlay */}
        {isExcluded ? (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-2 px-4 py-1.5 rounded-[4px] bg-accent-coral border-2 border-outline shadow-[3px_3px_0px_#09090B] font-mono text-[12px] font-bold text-on-accent-coral uppercase whitespace-nowrap pointer-events-none">
            <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>EXCLUDED FROM EXPORT — Click &apos;Exclude Image&apos; to restore</span>
          </div>
        ) : null}

        {/* Active Drawing Mode Hint Badge (top-left) */}
        {toolMode === 'draw' ? (
          <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-2 px-3 py-1 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] font-mono text-[11px] font-bold text-on-surface pointer-events-none">
            <span
              className="w-3 h-3 rounded-[2px] border border-outline shrink-0"
              style={{ backgroundColor: drawColor }}
              aria-hidden="true"
            />
            <span className="uppercase">DRAWING: {activeDrawClassName}</span>
          </div>
        ) : null}

        {/* Bottom-Right Floating Zoom & Dimensions Pill */}
        <div className="absolute bottom-3 right-3 z-10 px-3 py-1 rounded-[4px] bg-surface-container border-2 border-outline shadow-[2px_2px_0px_#09090B] font-mono text-[12px] font-medium text-on-surface tabular-nums pointer-events-none">
          {zoomPercent}% • {image.width}x{image.height}px
        </div>
      </div>
    )
  },
)

export default AnnotationCanvas
