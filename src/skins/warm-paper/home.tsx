import {
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useNavigate } from 'react-router'
import { getVersion } from 'tauri-plugin-mihomo-api'

import { useGroupDelays } from '@/hooks/use-group-delays'
import { useProfiles } from '@/hooks/use-profiles'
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
import type { SkinTrafficRange } from '@/skins/shared/use-skin-telemetry'
import { useSkinTelemetry } from '@/skins/shared/use-skin-telemetry'

import { useWpIsZh, useWpText } from './i18n'
import { Icon, Modal, PageHeader, Segmented } from './primitives'

const CHART_W = 600
const CHART_H = 150
const CHART_TOP = 6
const CHART_BOTTOM = 144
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

const smoothPath = (points: Array<[number, number]>) => {
  if (points.length === 0) return ''
  let path = `M ${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] ?? points[index]
    const current = points[index]
    const next = points[index + 1]
    const afterNext = points[index + 2] ?? next
    const c1x = current[0] + (next[0] - previous[0]) / 6
    const c1y = current[1] + (next[1] - previous[1]) / 6
    const c2x = next[0] - (afterNext[0] - current[0]) / 6
    const c2y = next[1] - (afterNext[1] - current[1]) / 6
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${next[0].toFixed(2)} ${next[1].toFixed(2)}`
  }
  return path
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

const ThroughputChart = ({
  history,
  scaleMax,
  isZh,
  range,
}: {
  history: ITrafficDataPoint[]
  scaleMax: number
  isZh: boolean
  range: SkinTrafficRange
}) => {
  const text = useWpText()
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const rangeMs = RANGE_MS[range]

  const timeline = useMemo(() => {
    if (history.length === 0) {
      return { points: [] as ChartPoint[], windowStart: 0, windowEnd: 0 }
    }
    const sorted = [...history].sort(
      (left, right) => left.timestamp - right.timestamp,
    )
    const windowEnd = sorted[sorted.length - 1].timestamp
    const windowStart = windowEnd - rangeMs
    const toY = (value: number) =>
      CHART_BOTTOM -
      (Math.min(value, scaleMax) / scaleMax) * (CHART_BOTTOM - CHART_TOP)
    const points = sorted
      .filter((point) => point.timestamp >= windowStart)
      .map((point) => ({
        x: clamp((point.timestamp - windowStart) / rangeMs, 0, 1) * CHART_W,
        yDown: toY(point.down),
        yUp: toY(point.up),
        down: point.down,
        up: point.up,
        timestamp: point.timestamp,
      }))
    return { points, windowStart, windowEnd }
  }, [history, rangeMs, scaleMax])

  const { points, windowStart, windowEnd } = timeline

  const downLine = useMemo(
    () => smoothPath(points.map((point) => [point.x, point.yDown])),
    [points],
  )
  const upLine = useMemo(
    () => smoothPath(points.map((point) => [point.x, point.yUp])),
    [points],
  )
  const hasArea = points.length > 1
  const firstX = points[0]?.x ?? 0
  const lastX = points[points.length - 1]?.x ?? CHART_W
  const downArea = hasArea
    ? `${downLine} L ${lastX.toFixed(2)} ${CHART_BOTTOM} L ${firstX.toFixed(2)} ${CHART_BOTTOM} Z`
    : ''
  const upArea = hasArea
    ? `${upLine} L ${lastX.toFixed(2)} ${CHART_BOTTOM} L ${firstX.toFixed(2)} ${CHART_BOTTOM} Z`
    : ''

  const active =
    hoverIndex !== null && points.length > 0
      ? points[clamp(hoverIndex, 0, points.length - 1)]
      : null

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (points.length === 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    const targetTimestamp = windowStart + ratio * rangeMs
    let nearest = 0
    let nearestDelta = Number.POSITIVE_INFINITY
    points.forEach((point, index) => {
      const delta = Math.abs(point.timestamp - targetTimestamp)
      if (delta < nearestDelta) {
        nearestDelta = delta
        nearest = index
      }
    })
    setHoverIndex(nearest)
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
      return isZh
        ? `${seconds}${text.sampledSecondsAgo}`
        : `${seconds}${text.sampledSecondsAgo}`
    }
    const minutes = (seconds / 60).toFixed(1)
    return isZh
      ? `${minutes}${text.sampledMinutesAgo}`
      : `${minutes}${text.sampledMinutesAgo}`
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
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIndex(null)}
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
}

const RECENT_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

const MiniBars = ({ counts }: { counts: number[] }) => {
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
}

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

export const Home = () => {
  const text = useWpText()
  const isZh = useWpIsZh()
  const navigate = useNavigate()
  const { refreshProxy } = useAppRefreshers()
  const { isProxyViewError } = useProxiesData()
  const {
    traffic,
    trafficRange,
    setTrafficRange,
    trafficHistory,
    trafficPeak,
    connections,
    memory,
    uptimeMs,
    runningMode,
    systemProxyEnabled,
    toggleSystemProxy,
    currentMode,
    isClashModePending,
    onChangeMode,
    activeProfile,
    mixedPort,
  } = useSkinTelemetry({
    includeTraffic: true,
    includeTrafficHistory: true,
    includeConnections: true,
    includeMemory: true,
    includeUptime: true,
  })
  const { mutateProfiles } = useProfiles()

  const { data: versionData } = useQuery({
    queryKey: ['getVersion'],
    queryFn: getVersion,
  })

  const { proxyView } = useProxiesData()
  const { rules } = useRulesData()
  const [restartOpen, setRestartOpen] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [updating, setUpdating] = useState(false)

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

  const scaleMax = useMemo(() => {
    let peak = 0
    for (const point of trafficHistory) {
      peak = Math.max(peak, point.down, point.up)
    }
    return niceMax(peak)
  }, [trafficHistory])

  const down = splitSpeed(traffic.down)
  const up = splitSpeed(traffic.up)

  const peakUnit = formatSpeed(trafficPeak.down)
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
  const coreVersion = versionData
    ? `Mihomo ${versionData.version.replace(/^v/, '')}`
    : '--'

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
    <div className="content">
      <PageHeader
        title={text.homeTitle}
        subtitle={
          <>
            <span>{modeLabel}</span>
            <span className="sub-sep" aria-hidden="true" />
            <span>
              {coreRunning
                ? `${text.uptimePrefix} ${formatUptimeText(uptimeMs, text)}`
                : text.uptimeUnknown}
            </span>
          </>
        }
        actions={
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
        }
      />
      <div className="bento">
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
              isZh={isZh}
              range={trafficRange}
            />
            <figcaption className="x-axis">
              {rangeAxisLabels(trafficRange, isZh).map((label) => (
                <span key={label}>{label}</span>
              ))}
            </figcaption>
          </figure>
        </section>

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
              <span
                className={`dot ${coreRunning ? 'dot-green' : 'dot-gray'}`}
              />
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
              <dd>{memory.inuse > 0 ? formatBytes(memory.inuse) : '--'}</dd>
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
                {systemProxyEnabled
                  ? text.sysProxyActive
                  : text.sysProxyInactive}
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
      </div>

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
    </div>
  )
}
