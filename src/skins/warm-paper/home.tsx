import {
  DragDropProvider,
  PointerSensor,
  type DragEndEvent,
} from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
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
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { getVersion } from 'tauri-plugin-mihomo-api'

import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useGroupDelays } from '@/hooks/use-group-delays'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useMemoryData } from '@/hooks/use-memory-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useSystemProxyState } from '@/hooks/use-system-proxy-state'
import { useAppUptime, useSystemState } from '@/hooks/use-system-state'
import { useVerge } from '@/hooks/use-verge'
import { navigationItems } from '@/pages/_navigation-meta'
import {
  useAppRefreshers,
  useProxiesData,
  useRulesData,
  useSystemData,
} from '@/providers/app-data-context'
import {
  entry_lightweight_mode,
  restartCore,
  updateProfile,
} from '@/services/cmds'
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
import { selectableGroup } from '@/skins/shared/proxy-groups'
import { SkinHomeCardsModal } from '@/skins/shared/skin-home-cards-modal'
import { SkinTestFormModal } from '@/skins/shared/skin-test-form-modal'
import { DEFAULT_HOME_CARDS, useHomeCards } from '@/skins/shared/use-home-cards'
import { useOptimisticSystemProxy } from '@/skins/shared/use-optimistic-system-proxy'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import { getCountryFlag, useSkinIpInfo } from '@/skins/shared/use-skin-ip-info'
import {
  useSkinGroupDelays,
  useSkinProxies,
} from '@/skins/shared/use-skin-proxies'
import { useSkinSystemInfo } from '@/skins/shared/use-skin-system-info'
import {
  useSkinConnectionSummary,
  useSkinTrafficTelemetry,
  type SkinTrafficRange,
} from '@/skins/shared/use-skin-telemetry'
import { useSkinTests, type SkinTestItem } from '@/skins/shared/use-skin-tests'
import {
  isInteractableMember,
  type ResolvedProxyMember,
} from '@/types/proxy-view'
import { compareByDelay } from '@/utils/delay'
import { openExternalUrl } from '@/utils/open-external-url'

import { useWpText } from './i18n'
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

const rangeAxisLabels = (
  range: SkinTrafficRange,
  minuteUnit: string,
  secondUnit: string,
  now: string,
) => {
  const unit = range === '5m' || range === '1h' ? minuteUnit : secondUnit
  const steps =
    range === '5m' ? ['-5', '-4', '-3', '-2'] : ['-60', '-45', '-30', '-15']
  return [...steps.map((step) => `${step}${unit}`), now]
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

const useTunMode = () => {
  const { verge, patchVerge } = useVerge()
  const { isTunModeAvailable } = useSystemState()
  const enabled = verge?.enable_tun_mode ?? false
  return {
    enabled,
    disabled: !isTunModeAvailable && !enabled,
    title: isTunModeAvailable,
    toggle: (next: boolean) => {
      patchVerge({ enable_tun_mode: next }).catch((error: unknown) =>
        showNotice.error(error),
      )
    },
  }
}

const HomeHeaderActions = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const { enabled: systemProxyEnabled, toggleSystemProxy } =
    useOptimisticSystemProxy()
  const { current: activeProfile, mutateProfiles } = useProfiles()
  const [updating, setUpdating] = useState(false)
  const [cardsOpen, setCardsOpen] = useState(false)
  const { homeCards, saveHomeCards } = useHomeCards()
  const tun = useTunMode()

  const handleSystemProxy = useCallback(
    (enabled: boolean) => {
      toggleSystemProxy(enabled).catch((error) => showNotice.error(error))
    },
    [toggleSystemProxy],
  )

  const handleUpdateSubscription = async () => {
    const uid = activeProfile?.uid
    if (!uid) return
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
      <button
        type="button"
        className="icon-btn header-icon-btn"
        title={t('home.page.tooltips.lightweightMode')}
        aria-label={t('home.page.tooltips.lightweightMode')}
        onClick={() =>
          void mutate(() => entry_lightweight_mode(), {
            id: 'entry-lightweight-mode',
            errorNotice: false,
          })
        }
      >
        <Icon name="bolt" />
      </button>
      <button
        type="button"
        className="icon-btn header-icon-btn"
        title={t('home.page.tooltips.manual')}
        aria-label={t('home.page.tooltips.manual')}
        onClick={() =>
          void openExternalUrl(
            'https://clash-verge-rev.github.io/index.html',
          ).catch(showNotice.error)
        }
      >
        <Icon name="globe" />
      </button>
      <button
        type="button"
        className="icon-btn header-icon-btn"
        title={t('home.page.tooltips.settings')}
        aria-label={t('home.page.tooltips.settings')}
        aria-haspopup="dialog"
        onClick={() => setCardsOpen(true)}
      >
        <Icon name="grid" />
      </button>
      <label
        className="proxy-switch-box"
        title={tun.title ? text.tunModeHelp : text.tunUnavailable}
      >
        <span className="switch-label">{text.tunModeLabel}</span>
        <input
          type="checkbox"
          className="switch-input"
          checked={tun.enabled}
          disabled={tun.disabled}
          aria-label={text.tunModeLabel}
          onChange={(event) => tun.toggle(event.target.checked)}
        />
      </label>
      <label className="proxy-switch-box">
        <span className="switch-label">{text.systemProxy}</span>
        <input
          type="checkbox"
          className="switch-input"
          checked={systemProxyEnabled}
          aria-label={text.systemProxy}
          onChange={(event) => handleSystemProxy(event.target.checked)}
        />
      </label>
      <button
        type="button"
        className={`btn btn-secondary${updating ? ' is-loading' : ''}`}
        style={{ minInlineSize: 98 }}
        disabled={!activeProfile?.uid || updating}
        aria-busy={updating}
        onClick={() => void handleUpdateSubscription()}
      >
        <Icon name="refresh" />
        <span>{updating ? text.updating : text.updateSubscription}</span>
      </button>
      <SkinHomeCardsModal
        Modal={Modal}
        open={cardsOpen}
        onClose={() => setCardsOpen(false)}
        homeCards={{ ...DEFAULT_HOME_CARDS, ...homeCards }}
        onSave={saveHomeCards}
      />
    </>
  )
}

const TrafficCard = () => {
  const text = useWpText()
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
          {rangeAxisLabels(
            trafficRange,
            text.minuteShort,
            text.secondsUnit,
            text.axisNow,
          ).map((label) => (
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

interface CoreCardFlags {
  profile: boolean
  proxy: boolean
  network: boolean
  mode: boolean
  clashinfo: boolean
}

type HomeProxySort = 'default' | 'latency' | 'name'

const ProxyQuickSwitch = ({
  activeGroupName,
  latencyLabels,
}: {
  activeGroupName?: string
  latencyLabels: { timeout: string; error: string }
}) => {
  const text = useWpText()
  const { t } = useTranslation()
  const { groups, timeout, selectNode, testGroupDelay, isGroupTesting } =
    useSkinProxies()
  const delaysByGroup = useSkinGroupDelays(groups)
  const [sort, setSort] = useLocalStorage<HomeProxySort>(
    'wp-home-proxy-sort',
    'default',
  )
  const [pickedGroup, setPickedGroup] = useState('')

  const groupOptions = useMemo(
    () => groups.filter(({ group }) => selectableGroup(group.type)),
    [groups],
  )

  const selected =
    groupOptions.find(({ group }) => group.name === pickedGroup) ??
    groupOptions.find(({ group }) => group.name === activeGroupName) ??
    groupOptions[0]
  const groupName = selected?.group.name ?? ''
  const groupDelays = groupName ? delaysByGroup.get(groupName) : undefined
  const groupTesting = groupName ? isGroupTesting(groupName) : false

  const delayOf = useCallback(
    (member: ResolvedProxyMember) => groupDelays?.of(member) ?? -1,
    [groupDelays],
  )

  const nodeOptions = useMemo(() => {
    if (!selected) return []
    const entries = selected.members
      .filter(({ member }) => isInteractableMember(member))
      .map(({ member, index }) => ({
        member,
        index,
        name: member.ref.name,
      }))
    if (sort === 'name') {
      return entries.sort((left, right) => left.name.localeCompare(right.name))
    }
    if (sort === 'latency') {
      return entries.sort((left, right) => {
        const byDelay = compareByDelay(
          delayOf(left.member),
          delayOf(right.member),
          timeout,
        )
        return byDelay || left.name.localeCompare(right.name)
      })
    }
    return entries
  }, [delayOf, selected, sort, timeout])

  if (!selected || !groupName) return null

  const currentMember = nodeOptions.some(
    (option) => option.name === selected.group.now,
  )
    ? (selected.group.now ?? '')
    : ''
  const sortLabel =
    sort === 'latency'
      ? text.sortLatency
      : sort === 'name'
        ? text.sortName
        : text.sortDefault

  return (
    <div className="proxy-quick">
      <div className="proxy-quick-row">
        <select
          className="select-input select-input-sm"
          aria-label={t('home.components.currentProxy.labels.group')}
          value={groupName}
          onChange={(event) => setPickedGroup(event.target.value)}
        >
          {groupOptions.map(({ group }) => (
            <option key={group.name} value={group.name}>
              {group.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-secondary btn-sm proxy-quick-test"
          title={text.testGroup}
          aria-label={text.testGroup}
          aria-busy={groupTesting}
          disabled={groupTesting}
          onClick={() => void testGroupDelay(groupName)}
        >
          {groupTesting ? (
            <span className="spinner-inline" aria-hidden="true" />
          ) : (
            <Icon name="bolt" />
          )}
        </button>
      </div>
      <div className="proxy-quick-row">
        <select
          className="select-input select-input-sm"
          aria-label={t('home.components.currentProxy.labels.proxy')}
          value={currentMember}
          onChange={(event) => selectNode(groupName, event.target.value)}
        >
          {nodeOptions.map(({ member, index, name }) => {
            const delay = delayOf(member)
            return (
              <option key={`${index}:${name}`} value={name}>
                {delay >= 0
                  ? `${name} · ${formatLatency(delay, timeout, latencyLabels)}`
                  : name}
              </option>
            )
          })}
        </select>
      </div>
      <div className="proxy-quick-row">
        <select
          className="select-input select-input-sm"
          aria-label={sortLabel}
          title={sortLabel}
          value={sort}
          onChange={(event) => setSort(event.target.value as HomeProxySort)}
        >
          <option value="default">{text.sortDefault}</option>
          <option value="latency">{text.sortLatency}</option>
          <option value="name">{text.sortName}</option>
        </select>
      </div>
    </div>
  )
}

const CoreStatusCard = ({ cards }: { cards: CoreCardFlags }) => {
  const text = useWpText()
  const { t } = useTranslation()
  const latencyLabels = {
    timeout: t('shared.labels.timeout'),
    error: t('shared.feedback.errors.label'),
  }
  const pageVisible = useSkinPageVisible()
  const { refreshProxy } = useAppRefreshers()
  const { proxyView } = useProxiesData(pageVisible)
  const { rules } = useRulesData()
  const { systemProxyAddress } = useSystemData()
  const { runningMode } = useSystemState()
  const { indicator: systemProxyEnabled } = useSystemProxyState()
  const tun = useTunMode()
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
  const profileHome = activeProfile?.home ?? ''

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
        {cards.mode ? (
          <div className="mode-label">
            <span>{text.outboundMode}</span>
            <span className="head-note">{text.outboundModeNote}</span>
          </div>
        ) : null}
        {cards.mode ? (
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
        ) : null}
        {cards.profile || cards.proxy ? (
          <dl className="kv-list">
            {cards.profile ? (
              <div className="kv-row">
                <dt>{text.currentProfileLabel}</dt>
                <dd>
                  <span>{activeProfile?.name ?? text.defaultProfileName}</span>
                  {profileHome ? (
                    <button
                      type="button"
                      className="icon-btn"
                      title={t('profiles.components.menu.home')}
                      aria-label={t('profiles.components.menu.home')}
                      onClick={() =>
                        void openExternalUrl(profileHome).catch(
                          showNotice.error,
                        )
                      }
                    >
                      <Icon name="globe" />
                    </button>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {cards.proxy ? (
              <div className="kv-row">
                <dt>{text.currentNode}</dt>
                <dd>
                  <span>{currentNodeName || '--'}</span>
                  <span className={nodeLatencyClass}>
                    {formatLatency(nodeDelay, undefined, latencyLabels)}
                  </span>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        {cards.proxy && currentMode !== 'direct' ? (
          <ProxyQuickSwitch
            key={activeProfile?.uid ?? 'none'}
            activeGroupName={currentNode?.groupName}
            latencyLabels={latencyLabels}
          />
        ) : null}
        {cards.clashinfo || cards.network ? (
          <dl className="kv-list">
            {cards.clashinfo ? (
              <>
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
                <div className="kv-row">
                  <dt>{text.systemProxyAddress}</dt>
                  <dd>{systemProxyAddress || '--'}</dd>
                </div>
                <div className="kv-row">
                  <dt>{text.rulesCount}</dt>
                  <dd>{rules.length}</dd>
                </div>
              </>
            ) : null}
            {cards.network ? (
              <div className="kv-row">
                <dt>{text.tunModeLabel}</dt>
                <dd>
                  <span
                    className={
                      tun.enabled
                        ? 'status-badge status-ok'
                        : 'status-badge status-neutral'
                    }
                  >
                    {tun.enabled ? text.tunOn : text.tunOff}
                  </span>
                  <input
                    type="checkbox"
                    className="switch-input"
                    checked={tun.enabled}
                    disabled={tun.disabled}
                    aria-label={text.tunModeLabel}
                    title={tun.title ? text.tunModeHelp : text.tunUnavailable}
                    onChange={(event) => tun.toggle(event.target.checked)}
                  />
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        {cards.network || cards.clashinfo ? (
          <div className="card-foot">
            <span className="foot-note">
              {cards.network ? (
                <>
                  <span
                    className={`dot ${systemProxyEnabled ? 'dot-green' : 'dot-gray'}`}
                  />
                  <span>
                    {systemProxyEnabled
                      ? text.sysProxyActive
                      : text.sysProxyInactive}
                  </span>
                </>
              ) : null}
            </span>
            {cards.clashinfo ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ minInlineSize: 92 }}
                onClick={() => setRestartOpen(true)}
              >
                <Icon name="restart" />
                {text.restartCore}
              </button>
            ) : null}
          </div>
        ) : null}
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
  const { t } = useTranslation()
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
            <span className="metric-unit">
              {connections.activeCount === 1
                ? t('skin.common.activeConnectionsOne')
                : t('skin.common.activeConnections', {
                    n: connections.activeCount,
                  })}
            </span>
          </div>
          <div className="conn-sub">
            {text.newLastMinute}
            <br />
            <strong>{t('skin.common.newCount', { n: recentTotal })}</strong>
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

const testPointerSensor = PointerSensor.configure({
  activationConstraints: () => undefined,
})

const TestIcon = ({ item }: { item: SkinTestItem }) => {
  const icon = (item.icon ?? '').trim()
  const src = icon.startsWith('<svg')
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`
    : icon.startsWith('http') || icon.startsWith('data:')
      ? icon
      : ''

  if (!src) {
    return (
      <span className="test-icon test-icon-fallback">
        <Icon name="globe" />
      </span>
    )
  }
  return <img className="test-icon" alt={item.name} src={src} />
}

interface TestTileProps {
  item: SkinTestItem
  index: number
  delay: number | undefined
  onTest: (item: SkinTestItem) => void
  onEdit: (item: SkinTestItem) => void
  onDelete: (uid: string) => void
}

const TestTile = ({
  item,
  index,
  delay,
  onTest,
  onEdit,
  onDelete,
}: TestTileProps) => {
  const text = useWpText()
  const { t } = useTranslation()
  const latencyLabels = {
    timeout: t('shared.labels.timeout'),
    error: t('shared.feedback.errors.label'),
  }
  const [element, setElement] = useState<Element | null>(null)
  const handleRef = useRef<HTMLDivElement | null>(null)
  const { isDragging } = useSortable({
    id: item.uid,
    index,
    element,
    handle: handleRef,
  })

  const testing = delay === -2
  const measured = typeof delay === 'number' && delay >= 0
  const tone = measured ? getLatencyTone(delay) : 'untested'

  return (
    <div
      ref={setElement}
      className={`test-tile${isDragging ? ' is-dragging' : ''}`}
    >
      <div className="test-tile-handle" ref={handleRef} title={text.testDrag}>
        <TestIcon item={item} />
        <span className="test-tile-name">{item.name}</span>
      </div>
      <div className="test-tile-actions">
        <button
          type="button"
          className={`test-delay${measured ? ` tone-${tone}` : ''}`}
          disabled={testing}
          aria-busy={testing}
          onClick={() => onTest(item)}
        >
          {testing ? (
            <span className="spinner-inline" aria-hidden="true" />
          ) : measured ? (
            formatLatency(delay, undefined, latencyLabels)
          ) : (
            t('tests.components.item.actions.test')
          )}
        </button>
        <button
          type="button"
          className="icon-btn"
          title={t('shared.actions.edit')}
          aria-label={t('shared.actions.edit')}
          onClick={() => onEdit(item)}
        >
          <Icon name="sliders" />
        </button>
        <button
          type="button"
          className="icon-btn"
          title={t('shared.actions.delete')}
          aria-label={t('shared.actions.delete')}
          onClick={() => onDelete(item.uid)}
        >
          <Icon name="trash" />
        </button>
      </div>
    </div>
  )
}

const TestCard = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const {
    testList,
    delays,
    testingAll,
    testOne,
    testAll,
    createTest,
    updateTest,
    deleteTest,
    reorderTests,
  } = useSkinTests()
  const [formOpen, setFormOpen] = useState(false)
  const [editItem, setEditItem] = useState<SkinTestItem | null>(null)

  const openCreate = () => {
    setEditItem(null)
    setFormOpen(true)
  }

  const openEdit = (item: SkinTestItem) => {
    setEditItem(item)
    setFormOpen(true)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { operation, canceled } = event
    const { source, target } = operation
    if (canceled || !target || !isSortable(source)) return
    const { index: newIndex, initialIndex: oldIndex } = source.sortable
    void reorderTests(oldIndex, newIndex)
  }

  return (
    <section className="card span-6" aria-labelledby="wp-tests-title">
      <div className="card-head">
        <h2 className="card-label" id="wp-tests-title">
          {t('home.components.tests.title')}
        </h2>
        <div className="card-head-actions">
          <button
            type="button"
            className="icon-btn"
            title={t('tests.page.actions.testAll')}
            aria-label={t('tests.page.actions.testAll')}
            disabled={testingAll || testList.length === 0}
            onClick={() => void testAll()}
          >
            {testingAll ? (
              <span className="spinner-inline" aria-hidden="true" />
            ) : (
              <Icon name="activity" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn"
            title={t('tests.modals.test.title.create')}
            aria-label={t('tests.modals.test.title.create')}
            aria-haspopup="dialog"
            onClick={openCreate}
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>
      {testList.length === 0 ? (
        <p className="test-empty">{text.testsEmpty}</p>
      ) : (
        <DragDropProvider
          sensors={[testPointerSensor]}
          onDragEnd={handleDragEnd}
        >
          <div className="test-grid">
            {testList.map((item, index) => (
              <TestTile
                key={item.uid}
                item={item}
                index={index}
                delay={delays[item.uid]}
                onTest={(target) => void testOne(target)}
                onEdit={openEdit}
                onDelete={(uid) => void deleteTest(uid)}
              />
            ))}
          </div>
        </DragDropProvider>
      )}
      {formOpen ? (
        <SkinTestFormModal
          Modal={Modal}
          item={editItem ?? undefined}
          onClose={() => setFormOpen(false)}
          onSave={(form) =>
            editItem ? updateTest(editItem.uid, form) : createTest(form)
          }
        />
      ) : null}
    </section>
  )
}

const IpInfoCard = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const pageVisible = useSkinPageVisible()
  const {
    ipInfo,
    error,
    isLoading,
    refresh,
    showIp,
    toggleShowIp,
    autoRefresh,
    setAutoRefresh,
    countdown,
  } = useSkinIpInfo(pageVisible)

  const unknown = t('home.components.ipInfo.labels.unknown')
  const coords = `${ipInfo?.country_code ?? 'N/A'}, ${ipInfo?.longitude?.toFixed(2) ?? 'N/A'}, ${ipInfo?.latitude?.toFixed(2) ?? 'N/A'}`
  const countdownLabel = autoRefresh
    ? countdown.type === 'countdown'
      ? ` ${countdown.remainingSeconds}s`
      : ' …'
    : ''
  const location =
    [ipInfo?.city, ipInfo?.region].filter(Boolean).join(', ') || unknown

  return (
    <section className="card span-6" aria-labelledby="wp-ip-title">
      <div className="card-head">
        <h2 className="card-label" id="wp-ip-title">
          {t('home.components.ipInfo.title')}
        </h2>
        <button
          type="button"
          className="icon-btn"
          title={text.refreshNow}
          aria-label={text.refreshNow}
          aria-busy={isLoading}
          disabled={isLoading}
          onClick={() => void refresh()}
        >
          <Icon name="refresh" />
        </button>
      </div>
      {isLoading ? (
        <div className="ip-loading" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : error ? (
        <div className="ip-error">
          <span>
            {error instanceof Error
              ? error.message
              : t('home.components.ipInfo.errors.load')}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void refresh()}
          >
            {t('shared.actions.retry')}
          </button>
        </div>
      ) : (
        <>
          <div className="ip-hero">
            <span className="ip-flag" aria-hidden="true">
              {getCountryFlag(ipInfo?.country_code)}
            </span>
            <div className="ip-head">
              <div className="ip-country">{ipInfo?.country || unknown}</div>
              <div className="ip-address-row">
                <span className="ip-address mono">
                  {showIp
                    ? (ipInfo?.ip ?? '--')
                    : '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  title={showIp ? text.ipHide : text.ipShow}
                  aria-label={showIp ? text.ipHide : text.ipShow}
                  aria-pressed={showIp}
                  onClick={toggleShowIp}
                >
                  <Icon name={showIp ? 'eye-off' : 'eye'} />
                </button>
              </div>
            </div>
          </div>
          <dl className="kv-list">
            <div className="kv-row">
              <dt>{t('home.components.ipInfo.labels.asn')}</dt>
              <dd>{ipInfo?.asn ? `AS${ipInfo.asn}` : 'N/A'}</dd>
            </div>
            <div className="kv-row">
              <dt>{t('home.components.ipInfo.labels.isp')}</dt>
              <dd>{ipInfo?.organization || unknown}</dd>
            </div>
            <div className="kv-row">
              <dt>{t('home.components.ipInfo.labels.org')}</dt>
              <dd>{ipInfo?.asn_organization || unknown}</dd>
            </div>
            <div className="kv-row">
              <dt>{t('home.components.ipInfo.labels.location')}</dt>
              <dd>{location}</dd>
            </div>
            <div className="kv-row">
              <dt>{t('home.components.ipInfo.labels.timezone')}</dt>
              <dd>{ipInfo?.timezone || unknown}</dd>
            </div>
          </dl>
          <div className="card-foot">
            <label className="proxy-switch-box">
              <span className="switch-label">
                {t('home.components.ipInfo.labels.autoRefresh')}
                {countdownLabel}
              </span>
              <input
                type="checkbox"
                className="switch-input"
                checked={autoRefresh}
                aria-label={t('home.components.ipInfo.labels.autoRefresh')}
                onChange={(event) => setAutoRefresh(event.target.checked)}
              />
            </label>
            <span className="foot-note mono">{coords}</span>
          </div>
        </>
      )}
    </section>
  )
}

const SystemInfoCard = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    osInfo,
    autoLaunchEnabled,
    toggleAutoLaunch,
    modeLabelKey,
    isSidecarMode,
    installService,
    lastCheckUpdateText,
    checkingUpdate,
    checkForUpdate,
    appVersion,
  } = useSkinSystemInfo()

  return (
    <section className="card span-12" aria-labelledby="wp-sysinfo-title">
      <div className="card-head">
        <h2 className="card-label" id="wp-sysinfo-title">
          {t('home.components.systemInfo.title')}
        </h2>
        <button
          type="button"
          className="icon-btn"
          title={t('home.components.systemInfo.actions.settings')}
          aria-label={t('home.components.systemInfo.actions.settings')}
          onClick={() => void navigate('/settings')}
        >
          <Icon name="sliders" />
        </button>
      </div>
      <dl className="kv-list">
        <div className="kv-row">
          <dt>{t('home.components.systemInfo.fields.osInfo')}</dt>
          <dd>{osInfo || '--'}</dd>
        </div>
        <div className="kv-row">
          <dt>{t('home.components.systemInfo.fields.autoLaunch')}</dt>
          <dd>
            <button
              type="button"
              className={`status-badge ${autoLaunchEnabled ? 'status-ok' : 'status-neutral'} is-clickable`}
              onClick={() => void toggleAutoLaunch()}
            >
              {autoLaunchEnabled
                ? t('shared.statuses.enabled')
                : t('shared.statuses.disabled')}
            </button>
          </dd>
        </div>
        <div className="kv-row">
          <dt>{t('home.components.systemInfo.fields.runningMode')}</dt>
          <dd>
            <button
              type="button"
              className={`status-badge ${isSidecarMode ? 'status-warn is-clickable' : 'status-neutral'}`}
              disabled={!isSidecarMode}
              title={isSidecarMode ? text.installService : undefined}
              onClick={() => void installService()}
            >
              {t(modeLabelKey)}
            </button>
          </dd>
        </div>
        <div className="kv-row">
          <dt>{t('home.components.systemInfo.fields.lastCheckUpdate')}</dt>
          <dd>
            <button
              type="button"
              className="text-btn"
              disabled={checkingUpdate}
              onClick={() =>
                void checkForUpdate(() => void navigate('/settings'))
              }
            >
              {checkingUpdate ? text.loading : lastCheckUpdateText}
            </button>
          </dd>
        </div>
        <div className="kv-row">
          <dt>{t('home.components.systemInfo.fields.vergeVersion')}</dt>
          <dd>v{appVersion}</dd>
        </div>
      </dl>
    </section>
  )
}

export const Home = () => {
  const text = useWpText()
  const { homeCards } = useHomeCards()
  const show = (key: string) =>
    (homeCards[key] as boolean | undefined) ?? Boolean(DEFAULT_HOME_CARDS[key])
  const coreCards: CoreCardFlags = {
    profile: show('profile'),
    proxy: show('proxy'),
    network: show('network'),
    mode: show('mode'),
    clashinfo: show('clashinfo'),
  }
  const showCore =
    coreCards.profile ||
    coreCards.proxy ||
    coreCards.network ||
    coreCards.mode ||
    coreCards.clashinfo

  return (
    <div className="content">
      <PageHeader
        title={text.homeTitle}
        subtitle={<HomeHeaderSubtitle />}
        actions={<HomeHeaderActions />}
      />
      <div className="bento">
        {show('traffic') ? <TrafficCard /> : null}
        {showCore ? <CoreStatusCard cards={coreCards} /> : null}
        {show('test') ? <TestCard /> : null}
        {show('ip') ? <IpInfoCard /> : null}
        <ConnectionsBentoRow />
        {show('systeminfo') ? <SystemInfoCard /> : null}
      </div>
    </div>
  )
}
