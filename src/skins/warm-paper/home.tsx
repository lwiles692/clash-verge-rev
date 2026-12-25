import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useNavigate } from 'react-router'
import { getVersion } from 'tauri-plugin-mihomo-api'

import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useGroupDelays } from '@/hooks/use-group-delays'
import { useMemoryData } from '@/hooks/use-memory-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useSystemProxyState } from '@/hooks/use-system-proxy-state'
import { useAppUptime, useSystemState } from '@/hooks/use-system-state'
import { navigationItems } from '@/pages/_navigation-meta'
import {
  useAppRefreshers,
  useProxiesData,
  useRulesData,
} from '@/providers/app-data-context'
import { restartCore, updateProfile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { useQuery } from '@/services/query-client'
import { resolveSkinEntryNode } from '@/skins/shared/current-node'
import {
  formatBytes,
  formatLatency,
  formatSpeed,
  getLatencyTone,
} from '@/skins/shared/format'
import { useOptimisticSystemProxy } from '@/skins/shared/use-optimistic-system-proxy'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import {
  useSkinConnectionSummary,
  useSkinTrafficTelemetry,
  type SkinTrafficRange,
} from '@/skins/shared/use-skin-telemetry'

import { useWpIsZh, useWpText } from './i18n'
import { Icon, Modal, PageHeader, Segmented } from './primitives'

const CHART_W = 600
const CHART_H = 150
const CHART_TOP = 6
const CHART_BOTTOM = 144
const MAX_CHART_POINTS = 180
const AXIS_STEPS = [1, 0.75, 0.5, 0.25, 0]

const RANGE_MS: Record<SkinTrafficRange, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '1h': 3_600_000,
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

const splitSpeed = (bytes: number) => {
  const [value, unit] = formatSpeed(bytes).split(' ')
  return { value, unit: unit ?? '' }
}

const niceMax = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return 1024
  const exponent = Math.floor(Math.log10(value))
  const base = 10 ** exponent
  const scaled = value / base
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10
  return nice * base
}

const isChronological = (points: readonly ITrafficDataPoint[]) => {
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].timestamp < points[i - 1].timestamp) return false
  }
  return true
}

const decimatePoints = (
  points: readonly ITrafficDataPoint[],
  limit: number,
): readonly ITrafficDataPoint[] => {
  if (points.length <= limit) return points
  const result: ITrafficDataPoint[] = [points[0]]
  const innerCount = limit - 2
  const bucketSize = (points.length - 2) / innerCount
  for (let b = 0; b < innerCount; b += 1) {
    const start = 1 + Math.floor(b * bucketSize)
    const end = Math.min(
      points.length - 1,
      1 + Math.floor((b + 1) * bucketSize),
    )
    let best = points[start]
    let bestMag = best.down + best.up
    for (let i = start + 1; i < end; i += 1) {
      const mag = points[i].down + points[i].up
      if (mag > bestMag) {
        bestMag = mag
        best = points[i]
      }
    }
    result.push(best)
  }
  result.push(points[points.length - 1])
  return result
}

const smoothPath = (
  points: readonly ChartPoint[],
  ySelector: 'yDown' | 'yUp',
) => {
  const len = points.length
  if (len === 0) return ''
  let path = `M ${points[0].x.toFixed(1)} ${points[0][ySelector].toFixed(1)}`
  for (let index = 0; index < len - 1; index += 1) {
    const previous = index > 0 ? points[index - 1] : points[index]
    const current = points[index]
    const next = points[index + 1]
    const afterNext = index + 2 < len ? points[index + 2] : next
    const c1x = current.x + (next.x - previous.x) / 6
    const c1y = current[ySelector] + (next[ySelector] - previous[ySelector]) / 6
    const c2x = next.x - (afterNext.x - current.x) / 6
    const c2y =
      next[ySelector] - (afterNext[ySelector] - current[ySelector]) / 6
    path += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${next.x.toFixed(1)} ${next[ySelector].toFixed(1)}`
  }
  return path
}

const findNearestIndex = (points: readonly ChartPoint[], targetTs: number) => {
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (points[mid].timestamp < targetTs) lo = mid + 1
    else hi = mid
  }
  if (lo > 0) {
    const prevDelta = Math.abs(points[lo - 1].timestamp - targetTs)
    const currDelta = Math.abs(points[lo].timestamp - targetTs)
    if (prevDelta < currDelta) return lo - 1
  }
  return lo
}

const rangeAxisLabels = (range: SkinTrafficRange, isZh: boolean) => {
  if (isZh) {
    if (range === '5m')
      return ['-5 分钟', '-4 分钟', '-3 分钟', '-2 分钟', '现在']
    if (range === '1h')
      return ['-60 分钟', '-45 分钟', '-30 分钟', '-15 分钟', '现在']
    return ['-60 秒', '-45 秒', '-30 秒', '-15 秒', '现在']
  }
  if (range === '5m') return ['-5m', '-4m', '-3m', '-2m', 'now']
  if (range === '1h') return ['-60m', '-45m', '-30m', '-15m', 'now']
  return ['-60s', '-45s', '-30s', '-15s', 'now']
}

interface ChartPoint {
  x: number
  yDown: number
  yUp: number
  down: number
  up: number
  timestamp: number
}

const ThroughputChart = memo(
  ({
    history,
    scaleMax,
    range,
  }: {
    history: ITrafficDataPoint[]
    scaleMax: number
    range: SkinTrafficRange
  }) => {
    const text = useWpText()
    const [hoverIndex, setHoverIndex] = useState<number | null>(null)
    const rectRef = useRef<{ left: number; width: number } | null>(null)
    const rangeMs = RANGE_MS[range]

    const timeline = useMemo(() => {
      if (history.length === 0) {
        return { points: [] as ChartPoint[], windowStart: 0, windowEnd: 0 }
      }
      const sorted = isChronological(history)
        ? history
        : [...history].sort((left, right) => left.timestamp - right.timestamp)
      const windowEnd = sorted[sorted.length - 1].timestamp
      const windowStart = windowEnd - rangeMs

      let firstVisible = 0
      while (
        firstVisible < sorted.length &&
        sorted[firstVisible].timestamp < windowStart
      ) {
        firstVisible += 1
      }
      const inWindow = firstVisible === 0 ? sorted : sorted.slice(firstVisible)
      const sampled = decimatePoints(inWindow, MAX_CHART_POINTS)
      const ySpan = CHART_BOTTOM - CHART_TOP

      const points: ChartPoint[] = new Array(sampled.length)
      for (let i = 0; i < sampled.length; i += 1) {
        const point = sampled[i]
        points[i] = {
          x: clamp((point.timestamp - windowStart) / rangeMs, 0, 1) * CHART_W,
          yDown:
            CHART_BOTTOM - (Math.min(point.down, scaleMax) / scaleMax) * ySpan,
          yUp: CHART_BOTTOM - (Math.min(point.up, scaleMax) / scaleMax) * ySpan,
          down: point.down,
          up: point.up,
          timestamp: point.timestamp,
        }
      }
      return { points, windowStart, windowEnd }
    }, [history, rangeMs, scaleMax])

    const { points, windowStart, windowEnd } = timeline

    const { downLine, upLine, downArea, upArea } = useMemo(() => {
      const dLine = smoothPath(points, 'yDown')
      const uLine = smoothPath(points, 'yUp')
      if (points.length <= 1) {
        return { downLine: dLine, upLine: uLine, downArea: '', upArea: '' }
      }
      const firstX = points[0].x.toFixed(1)
      const lastX = points[points.length - 1].x.toFixed(1)
      return {
        downLine: dLine,
        upLine: uLine,
        downArea: `${dLine} L ${lastX} ${CHART_BOTTOM} L ${firstX} ${CHART_BOTTOM} Z`,
        upArea: `${uLine} L ${lastX} ${CHART_BOTTOM} L ${firstX} ${CHART_BOTTOM} Z`,
      }
    }, [points])

    const active =
      hoverIndex !== null && points.length > 0
        ? points[clamp(hoverIndex, 0, points.length - 1)]
        : null

    const handlePointerEnter = (
      event: ReactPointerEvent<HTMLButtonElement>,
    ) => {
      const rect = event.currentTarget.getBoundingClientRect()
      rectRef.current = { left: rect.left, width: rect.width }
    }

    const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (points.length === 0) return
      let rect = rectRef.current
      if (!rect || rect.width <= 0) {
        const measured = event.currentTarget.getBoundingClientRect()
        rect = { left: measured.left, width: measured.width }
        rectRef.current = rect
      }
      if (rect.width <= 0) return
      const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1)
      const targetTimestamp = windowStart + ratio * rangeMs
      const nearest = findNearestIndex(points, targetTimestamp)
      setHoverIndex((prev) => (prev === nearest ? prev : nearest))
    }

    const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (points.length === 0) return
      const currentIndex = hoverIndex ?? points.length - 1
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setHoverIndex(clamp(currentIndex - 1, 0, points.length - 1))
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        setHoverIndex(clamp(currentIndex + 1, 0, points.length - 1))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setHoverIndex(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setHoverIndex(points.length - 1)
      } else if (event.key === 'Escape') {
        setHoverIndex(null)
      }
    }

    const pctX = active ? (active.x / CHART_W) * 100 : 0
    const pctDown = active ? (active.yDown / CHART_H) * 100 : 0
    const pctUp = active ? (active.yUp / CHART_H) * 100 : 0
    const tooltipStyle: CSSProperties = {
      left: `${pctX}%`,
      top: `${clamp(Math.min(pctDown, pctUp) - 18, 16, 78)}%`,
      transform:
        pctX > 62
          ? 'translate(calc(-100% - 12px), -50%)'
          : 'translate(12px, -50%)',
    }

    const agoMs = active ? Math.max(windowEnd - active.timestamp, 0) : 0
    const agoLabel = (() => {
      if (!active) return ''
      const seconds = Math.round(agoMs / 1000)
      if (seconds < 2) return text.justSampled
      if (seconds < 60) {
        return `${seconds}${text.sampledSecondsAgo}`
      }
      const minutes = (seconds / 60).toFixed(1)
      return `${minutes}${text.sampledMinutesAgo}`
    })()

    return (
      <div className="chart-body">
        <div className="y-axis" aria-hidden="true">
          {AXIS_STEPS.map((fraction) => {
            const value = scaleMax * fraction
            return (
              <span key={String(fraction)}>
                {value === 0 ? '0' : formatBytes(value, 0)}
              </span>
            )
          })}
        </div>
        <button
          type="button"
          className={`plot${active ? ' is-hovering' : ''}`}
          aria-label={text.throughputLabel}
          onPointerEnter={handlePointerEnter}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => {
            rectRef.current = null
            setHoverIndex(null)
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => setHoverIndex(null)}
        >
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="wpDlFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#7A5AF8" stopOpacity="0.14" />
                <stop offset="1" stopColor="#7A5AF8" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="wpUlFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#0891B2" stopOpacity="0.1" />
                <stop offset="1" stopColor="#0891B2" stopOpacity="0" />
              </linearGradient>
            </defs>
            {AXIS_STEPS.map((fraction) => {
              const y = CHART_TOP + (CHART_BOTTOM - CHART_TOP) * (1 - fraction)
              return (
                <line
                  key={String(fraction)}
                  className="grid-line"
                  x1="0"
                  x2={CHART_W}
                  y1={y}
                  y2={y}
                />
              )
            })}
            <path d={downArea} fill="url(#wpDlFill)" />
            <path d={upArea} fill="url(#wpUlFill)" />
            <path className="ul-line" d={upLine} />
            <path className="dl-line" d={downLine} />
          </svg>
          {active ? (
            <>
              <span className="crosshair" style={{ left: `${pctX}%` }} />
              <span
                className="hover-dot down"
                style={{ left: `${pctX}%`, top: `${pctDown}%` }}
              />
              <span
                className="hover-dot up"
                style={{ left: `${pctX}%`, top: `${pctUp}%` }}
              />
              <span className="chart-tooltip" style={tooltipStyle}>
                <span className="tt-time">{agoLabel}</span>
                <span className="tt-row">
                  <span className="tt-name">
                    <span className="line-swatch down" />
                    {text.download}
                  </span>
                  <span className="tt-val">{formatSpeed(active.down)}</span>
                </span>
                <span className="tt-row">
                  <span className="tt-name">
                    <span className="line-swatch up" />
                    {text.upload}
                  </span>
                  <span className="tt-val">{formatSpeed(active.up)}</span>
                </span>
              </span>
            </>
          ) : null}
        </button>
      </div>
    )
  },
)

const RECENT_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

const MiniBars = memo(({ counts }: { counts: number[] }) => {
  const max = Math.max(...counts, 1)
  return (
    <svg viewBox="0 0 240 58" aria-hidden="true">
      <line
        x1="0"
        x2="240"
        y1="20"
        y2="20"
        stroke="rgba(24,28,35,0.05)"
        strokeWidth="1"
      />
      <line
        x1="0"
        x2="240"
        y1="39"
        y2="39"
        stroke="rgba(24,28,35,0.05)"
        strokeWidth="1"
      />
      <g fill="var(--purple)">
        {RECENT_SLOTS.map((slot) => {
          const value = counts[slot] ?? 0
          const height = value > 0 ? Math.max(3, (value / max) * 45) : 2
          const opacity = value > 0 ? 0.5 + (value / max) * 0.5 : 0.24
          return (
            <rect
              key={slot}
              x={slot * 20 + 5.5}
              y={56 - height}
              width={9}
              height={height}
              rx="3"
              opacity={opacity}
            />
          )
        })}
      </g>
      <line
        x1="0"
        x2="240"
        y1="56.5"
        y2="56.5"
        stroke="rgba(24,28,35,0.10)"
        strokeWidth="1"
      />
    </svg>
  )
})

const formatUptimeText = (
  uptimeMs: number,
  text: ReturnType<typeof useWpText>,
) => {
  const totalMinutes = Math.floor(uptimeMs / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours > 0) {
    return `${hours}${text.hoursUnit}${minutes}${text.minutesUnit}`
  }
  return `${minutes}${text.minuteShort}`
}

const HomeHeaderSubtitle = () => {
  const text = useWpText()
  const pageVisible = useSkinPageVisible()
  const { runningMode } = useSystemState()
  const { currentMode } = useClashModeController()
  const uptimeMs = useAppUptime(pageVisible)

  const coreRunning = runningMode !== 'NotRunning'
  const modeLabel =
    currentMode === 'global'
      ? text.modeGlobal
      : currentMode === 'direct'
        ? text.modeDirect
        : text.modeRule

  return (
    <>
      <span>{modeLabel}</span>
      <span className="sub-sep" aria-hidden="true" />
      <span>
        {coreRunning
          ? `${text.uptimePrefix} ${formatUptimeText(uptimeMs, text)}`
          : text.uptimeUnknown}
      </span>
    </>
  )
}

const HomeHeaderActions = () => {
  const text = useWpText()
  const { enabled: systemProxyEnabled, toggleSystemProxy } =
    useOptimisticSystemProxy()
  const { current: activeProfile, mutateProfiles } = useProfiles()
  const [updating, setUpdating] = useState(false)

  const handleSystemProxy = useCallback(
    (enabled: boolean) => {
      toggleSystemProxy(enabled).catch((error) => showNotice.error(error))
    },
    [toggleSystemProxy],
  )

  const handleUpdateSubscription = async () => {
    const uid = activeProfile?.uid
    if (!uid || activeProfile?.type !== 'remote') return
    setUpdating(true)
    try {
      await mutate(() => updateProfile(uid), {
        id: `update-profile:${uid}`,
        errorNotice: false,
      })
      await mutateProfiles()
    } catch (error) {
      showNotice.error(error)
    } finally {
      setUpdating(false)
    }
  }

  return (
    <>
      <label className="proxy-switch-box">
        <span className="switch-label">{text.systemProxy}</span>
        <input
          type="checkbox"
          className="switch-input"
          checked={systemProxyEnabled}
          onChange={(event) => handleSystemProxy(event.target.checked)}
        />
      </label>
      <button
        type="button"
        className={`btn btn-secondary${updating ? ' is-loading' : ''}`}
        style={{ minInlineSize: 98 }}
        disabled={!activeProfile?.uid || activeProfile.type !== 'remote'}
        aria-busy={updating}
        onClick={() => void handleUpdateSubscription()}
      >
        <Icon name="refresh" />
        <span>{updating ? text.updating : text.updateSubscription}</span>
      </button>
    </>
  )
}

const TrafficCard = () => {
  const text = useWpText()
  const isZh = useWpIsZh()
  const {
    traffic,
    trafficRange,
    setTrafficRange,
    trafficHistory,
    trafficPeak,
  } = useSkinTrafficTelemetry(true)

  const scaleMax = useMemo(
    () => niceMax(Math.max(trafficPeak.down, trafficPeak.up)),
    [trafficPeak.down, trafficPeak.up],
  )

  const down = splitSpeed(traffic.down)
  const up = splitSpeed(traffic.up)
  const peakUnit = formatSpeed(trafficPeak.down)

  return (
    <section
      className="card card-traffic span-8"
      aria-labelledby="wp-traffic-title"
    >
      <div className="card-head">
        <div className="traffic-head-left">
          <h2 className="card-label" id="wp-traffic-title">
            {text.trafficTitle}
          </h2>
          <span className="head-note">
            <i className="live-dot" aria-hidden="true" />
            {text.trafficLive}
          </span>
        </div>
        <Segmented
          compact
          label={text.trafficTitle}
          value={trafficRange}
          onChange={setTrafficRange}
          options={[
            { value: '1m' as const, label: text.range1m },
            { value: '5m' as const, label: text.range5m },
            { value: '1h' as const, label: text.range1h },
          ]}
        />
      </div>
      <div className="traffic-metrics">
        <div className="metric-pair">
          <div className="metric">
            <div className="metric-caption">
              <span className="line-swatch down" aria-hidden="true" />
              {text.download}
            </div>
            <div className="metric-value-row">
              <span className="metric-value">{down.value}</span>
              <span className="metric-unit">{down.unit}</span>
            </div>
          </div>
          <div className="metric">
            <div className="metric-caption">
              <span className="line-swatch up" aria-hidden="true" />
              {text.upload}
            </div>
            <div className="metric-value-row">
              <span className="metric-value">{up.value}</span>
              <span className="metric-unit">{up.unit}</span>
            </div>
          </div>
        </div>
        <div className="peak-note">
          <div className="peak-note-label">{text.peakDownload}</div>
          <div className="peak-note-value">{peakUnit}</div>
        </div>
      </div>
      <figure className="chart-wrap">
        <ThroughputChart
          history={trafficHistory}
          scaleMax={scaleMax}
          range={trafficRange}
        />
        <figcaption className="x-axis">
          {rangeAxisLabels(trafficRange, isZh).map((label) => (
            <span key={label}>{label}</span>
          ))}
        </figcaption>
      </figure>
    </section>
  )
}

const CoreMemoryValue = () => {
  const pageVisible = useSkinPageVisible()
  const { response: memoryResponse } = useMemoryData({ enabled: pageVisible })
  const inuse = pageVisible ? (memoryResponse.data?.inuse ?? 0) : 0
  return <dd>{inuse > 0 ? formatBytes(inuse) : '--'}</dd>
}

const CoreStatusCard = () => {
  const text = useWpText()
  const isZh = useWpIsZh()
  const pageVisible = useSkinPageVisible()
  const { refreshProxy } = useAppRefreshers()
  const { proxyView } = useProxiesData(pageVisible)
  const { rules } = useRulesData()
  const { runningMode } = useSystemState()
  const { indicator: systemProxyEnabled } = useSystemProxyState()
  const {
    currentMode,
    isPending: isClashModePending,
    onChangeMode,
  } = useClashModeController()
  const mixedPort = useDisplayedMixedPort()
  const { current: activeProfile } = useProfiles()
  const { data: versionData } = useQuery({
    queryKey: ['getVersion'],
    queryFn: getVersion,
  })
  const [restartOpen, setRestartOpen] = useState(false)
  const [restarting, setRestarting] = useState(false)

  const coreRunning = runningMode !== 'NotRunning'
  const modeLabel =
    currentMode === 'global'
      ? text.modeGlobal
      : currentMode === 'direct'
        ? text.modeDirect
        : text.modeRule

  const currentNode = useMemo(
    () => resolveSkinEntryNode(proxyView, currentMode, rules),
    [proxyView, currentMode, rules],
  )
  const currentNodeName = currentNode?.name ?? ''
  const delay = useGroupDelays(
    currentNode?.groupName ?? '',
    currentNode?.member,
    false,
  )
  const nodeDelay = typeof delay === 'number' ? delay : -1
  const nodeTone = getLatencyTone(nodeDelay)
  const nodeLatencyClass =
    nodeTone === 'good'
      ? 'lat-inline'
      : nodeTone === 'untested' || nodeTone === 'testing'
        ? 'lat-inline text-muted'
        : 'lat-inline is-poor'

  const coreVersion = versionData
    ? `Mihomo ${versionData.version.replace(/^v/, '')}`
    : '--'

  const handleRestart = async () => {
    setRestarting(true)
    try {
      await mutate(() => restartCore(), {
        id: 'restart-core',
        errorNotice: false,
      })
      await refreshProxy()
    } catch (error) {
      showNotice.error(error)
    } finally {
      setRestarting(false)
      setRestartOpen(false)
    }
  }

  return (
    <>
      <section
        className="card span-4 card-core"
        style={{ minBlockSize: 326 }}
        aria-labelledby="wp-core-title"
      >
        <div className="card-head">
          <h2 className="card-label" id="wp-core-title">
            {text.coreStatusTitle}
          </h2>
          <span
            className={`status-badge ${coreRunning ? 'status-ok' : 'status-neutral'}`}
          >
            <span className={`dot ${coreRunning ? 'dot-green' : 'dot-gray'}`} />
            {coreRunning ? text.coreRunningBadge : text.coreStoppedBadge}
          </span>
        </div>
        <div className="mode-label">
          <span>{text.outboundMode}</span>
          <span className="head-note">{text.outboundModeNote}</span>
        </div>
        <Segmented
          className="mode-seg"
          label={text.outboundMode}
          value={currentMode ?? 'rule'}
          onChange={(mode) => {
            if (isClashModePending) return
            void onChangeMode(mode).catch((error: unknown) =>
              showNotice.error(error),
            )
          }}
          options={[
            { value: 'rule' as const, label: text.modeRuleShort },
            { value: 'global' as const, label: text.modeGlobalShort },
            { value: 'direct' as const, label: text.modeDirectShort },
          ]}
        />
        <dl className="kv-list">
          <div className="kv-row">
            <dt>{text.currentNode}</dt>
            <dd>
              <span>{currentNodeName || '--'}</span>
              <span className={nodeLatencyClass}>
                {formatLatency(nodeDelay, undefined, isZh)}
              </span>
            </dd>
          </div>
          <div className="kv-row">
            <dt>{text.coreVersion}</dt>
            <dd>{coreVersion}</dd>
          </div>
          <div className="kv-row">
            <dt>{text.memoryUsage}</dt>
            <CoreMemoryValue />
          </div>
          <div className="kv-row">
            <dt>{text.mixedPort}</dt>
            <dd>{mixedPort ?? '--'}</dd>
          </div>
        </dl>
        <div className="card-foot">
          <span className="foot-note">
            <span
              className={`dot ${systemProxyEnabled ? 'dot-green' : 'dot-gray'}`}
            />
            <span>
              {systemProxyEnabled ? text.sysProxyActive : text.sysProxyInactive}
            </span>
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minInlineSize: 92 }}
            onClick={() => setRestartOpen(true)}
          >
            <Icon name="restart" />
            {text.restartCore}
          </button>
        </div>
      </section>

      <Modal
        open={restartOpen}
        title={text.restartDialogTitle}
        description={text.restartDialogDesc}
        onClose={() => setRestartOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRestartOpen(false)}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={restarting}
              onClick={() => void handleRestart()}
            >
              {restarting ? text.loading : text.restartCore}
            </button>
          </>
        }
      >
        <div className="modal-note">
          <div className="modal-note-row">
            <span>{text.currentModeLabel}</span>
            <strong>{modeLabel}</strong>
          </div>
          <div className="modal-note-row">
            <span>{text.currentProfileLabel}</span>
            <strong>{activeProfile?.name ?? text.defaultProfileName}</strong>
          </div>
          <div className="modal-note-row">
            <span>{text.expectedInterrupt}</span>
            <strong>{text.expectedInterruptValue}</strong>
          </div>
        </div>
      </Modal>
    </>
  )
}

const ConnectionsBentoRow = () => {
  const text = useWpText()
  const navigate = useNavigate()
  const { isProxyViewError } = useProxiesData(false)
  const connections = useSkinConnectionSummary(true)

  const recentTotal = connections.recentCounts.reduce(
    (sum, value) => sum + value,
    0,
  )

  const outboundTotal =
    connections.outbound.proxy +
    connections.outbound.direct +
    connections.outbound.reject
  const outboundPct = (value: number) =>
    outboundTotal > 0 ? Math.round((value / outboundTotal) * 100) : 0
  const outboundRows = [
    {
      key: 'proxy',
      color: 'var(--purple)',
      name: text.outboundProxy,
      desc: text.outboundProxyDesc,
      bytes: connections.outbound.proxy,
    },
    {
      key: 'direct',
      color: 'var(--cyan)',
      name: text.outboundDirect,
      desc: text.outboundDirectDesc,
      bytes: connections.outbound.direct,
    },
    {
      key: 'reject',
      color: 'var(--dot-gray)',
      name: text.outboundReject,
      desc: text.outboundRejectDesc,
      bytes: connections.outbound.reject,
    },
  ]

  const topHostMax = connections.topHosts[0]?.bytes ?? 0

  return (
    <>
      <section
        className="card span-4"
        style={{ minBlockSize: 282 }}
        aria-labelledby="wp-conn-title"
      >
        <div className="card-head">
          <h2 className="card-label" id="wp-conn-title">
            {text.connectionsOverview}
          </h2>
          <span
            className="status-badge status-neutral"
            style={{ blockSize: 20, fontSize: 11 }}
          >
            TCP {connections.tcpCount} · UDP {connections.udpCount}
          </span>
        </div>
        <div className="metric-inline">
          <div className="metric-value-row">
            <span className="metric-value">{connections.activeCount}</span>
            <span className="metric-unit">{text.activeConnectionUnit}</span>
          </div>
          <div className="conn-sub">
            {text.newLastMinute}
            <br />
            <strong>
              {recentTotal}
              {text.newTimesUnit}
            </strong>
          </div>
        </div>
        <figure
          className="mini-bars"
          style={{ marginBlockStart: 8 }}
          aria-label={text.newConnChartLabel}
        >
          <MiniBars counts={connections.recentCounts} />
        </figure>
        <div className="mini-axis">
          <span>{text.agoOneMinute}</span>
          <span>{text.agoHalfMinute}</span>
          <span>{text.axisNow}</span>
        </div>
        <div className="card-foot">
          <span className="foot-note">{text.perBarNote}</span>
          <button
            type="button"
            className="text-btn"
            onClick={() => void navigate(navigationItems.connections.path)}
          >
            {text.viewConnections}
            <Icon name="chevron-right" />
          </button>
        </div>
      </section>

      <section
        className="card span-4"
        style={{ minBlockSize: 282 }}
        aria-labelledby="wp-outbound-title"
      >
        <div className="card-head">
          <h2 className="card-label" id="wp-outbound-title">
            {text.outboundTitle}
          </h2>
          <span className="head-note">{text.outboundNote}</span>
        </div>
        <div className="outbound-bar" aria-hidden="true">
          {outboundRows.map((row) => (
            <span
              key={row.key}
              style={{
                width: `${outboundPct(row.bytes)}%`,
                background: row.color,
              }}
            />
          ))}
        </div>
        <ul className="outbound-list">
          {outboundRows.map((row) => (
            <li className="outbound-row" key={row.key}>
              <div className="out-left">
                <span className="swatch" style={{ background: row.color }} />
                <div>
                  <div className="out-name">{row.name}</div>
                  <div className="out-desc">{row.desc}</div>
                </div>
              </div>
              <div className="out-right">
                <div className="out-pct">{outboundPct(row.bytes)}%</div>
                <div className="out-gb">{formatBytes(row.bytes)}</div>
              </div>
            </li>
          ))}
        </ul>
        <div className="card-foot">
          <span className="foot-note">
            <span
              className={`dot ${isProxyViewError ? 'dot-amber' : 'dot-green'}`}
            />
            {isProxyViewError ? text.coreStopped : text.routingHealthy}
          </span>
          <button
            type="button"
            className="text-btn"
            onClick={() => void navigate(navigationItems.rules.path)}
          >
            {text.viewRoutingRules}
            <Icon name="chevron-right" />
          </button>
        </div>
      </section>

      <section
        className="card span-4"
        style={{ minBlockSize: 282 }}
        aria-labelledby="wp-rank-title"
      >
        <div className="card-head">
          <h2 className="card-label" id="wp-rank-title">
            {text.topTargets}
          </h2>
          <button
            type="button"
            className="text-btn"
            onClick={() => void navigate(navigationItems.connections.path)}
          >
            {text.viewAll}
            <Icon name="chevron-right" />
          </button>
        </div>
        <ol className="rank-list">
          {connections.topHosts.map((entry, index) => (
            <li key={entry.host}>
              <div className="rank-top">
                <span className="rank-name">
                  <span className="rank-idx">{index + 1}</span>
                  <span className="rank-domain">{entry.host}</span>
                </span>
                <span className="rank-val">{formatBytes(entry.bytes)}</span>
              </div>
              <div className="rank-track">
                <span
                  className="rank-fill"
                  style={{
                    ['--w' as string]: `${topHostMax > 0 ? Math.max((entry.bytes / topHostMax) * 100, 6) : 0}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
        <div className="card-foot">
          <span className="foot-note">{text.topTargetsNote}</span>
        </div>
      </section>
    </>
  )
}

export const Home = () => {
  const text = useWpText()

  return (
    <div className="content">
      <PageHeader
        title={text.homeTitle}
        subtitle={<HomeHeaderSubtitle />}
        actions={<HomeHeaderActions />}
      />
      <div className="bento">
        <TrafficCard />
        <CoreStatusCard />
        <ConnectionsBentoRow />
      </div>
    </div>
  )
}
