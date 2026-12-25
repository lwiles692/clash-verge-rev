import { useVirtualizer } from '@tanstack/react-virtual'
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'

interface VirtualGridProps<T> {
  items: readonly T[]
  scrollRef: RefObject<HTMLElement | null>
  minColWidth: number
  rowHeight: number
  gap: number
  overscan?: number
  className?: string
  renderItem: (item: T, index: number) => ReactNode
}

const lastKnownColumns = new Map<string, number>()

const computeColumns = (width: number, minColWidth: number, gap: number) =>
  width > 0 ? Math.max(1, Math.floor((width + gap) / (minColWidth + gap))) : 1

const initialColumns = (minColWidth: number, gap: number) => {
  const key = `${minColWidth}:${gap}`
  const cached = lastKnownColumns.get(key)
  if (cached) return cached
  if (typeof window === 'undefined') return 1
  return computeColumns(
    Math.max(minColWidth, window.innerWidth - 320),
    minColWidth,
    gap,
  )
}

export function VirtualGrid<T>({
  items,
  scrollRef,
  minColWidth,
  rowHeight,
  gap,
  overscan = 4,
  className,
  renderItem,
}: VirtualGridProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState(() => ({
    columns: initialColumns(minColWidth, gap),
    scrollMargin: 0,
  }))

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const updateMetrics = () => {
      const width = container.clientWidth
      if (width <= 0) return
      const nextCols = computeColumns(width, minColWidth, gap)
      lastKnownColumns.set(`${minColWidth}:${gap}`, nextCols)
      const scrollEl = scrollRef.current
      const nextMargin = scrollEl
        ? Math.max(
            0,
            Math.round(
              container.getBoundingClientRect().top -
                scrollEl.getBoundingClientRect().top +
                scrollEl.scrollTop,
            ),
          )
        : 0
      setMetrics((prev) =>
        prev.columns === nextCols && prev.scrollMargin === nextMargin
          ? prev
          : { columns: nextCols, scrollMargin: nextMargin },
      )
    }

    const rafId = window.requestAnimationFrame(updateMetrics)
    const observer = new ResizeObserver(updateMetrics)
    observer.observe(container)
    const scrollEl = scrollRef.current
    if (scrollEl && scrollEl !== container) {
      observer.observe(scrollEl)
    }

    return () => {
      window.cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [gap, items.length, minColWidth, scrollRef])

  const { columns, scrollMargin } = metrics
  const rowCount = Math.ceil(items.length / columns)
  const rowStep = rowHeight + gap

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowStep,
    scrollMargin,
    overscan,
  })

  const virtualRows = virtualizer.getVirtualItems()
  const totalHeight = Math.max(0, virtualizer.getTotalSize() - gap)

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: totalHeight,
      }}
    >
      {virtualRows.map((virtualRow) => {
        const startIndex = virtualRow.index * columns
        const endIndex = Math.min(items.length, startIndex + columns)
        const cells: ReactNode[] = []
        for (let i = startIndex; i < endIndex; i += 1) {
          cells.push(renderItem(items[i], i))
        }
        return (
          <div
            key={virtualRow.index}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              display: 'grid',
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap,
              transform: `translateY(${virtualRow.start - scrollMargin}px)`,
              contain: 'layout style',
            }}
          >
            {cells}
          </div>
        )
      })}
    </div>
  )
}
