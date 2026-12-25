import { memo, useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'

import { useClash, useClashInfo } from '@/hooks/use-clash'
import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useGroupDelays } from '@/hooks/use-group-delays'
import { useMemoryData } from '@/hooks/use-memory-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useSystemProxyState } from '@/hooks/use-system-proxy-state'
import { useAppUptime, useSystemState } from '@/hooks/use-system-state'
import { navigationItems } from '@/pages/_navigation-meta'
import { useRulesData, useSystemData } from '@/providers/app-data-context'
import { updateProfile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import {
  classifyConnectionOutbound,
  connectionHost,
  parseTimestampMs,
} from '@/skins/shared/connection-summary'
import { resolveSkinCurrentNode } from '@/skins/shared/current-node'
import {
  extractRegionCode,
  formatBytes,
  formatUptime,
} from '@/skins/shared/format'
import { groupTypeZh } from '@/skins/shared/labels'
import type { SkinProxyGroup } from '@/skins/shared/proxy-groups'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import { useSkinProxies } from '@/skins/shared/use-skin-proxies'
import {
  useSkinConnectionSummary,
  useSkinTrafficTelemetry,
  type SkinTrafficRange,
} from '@/skins/shared/use-skin-telemetry'
import type { ProxyViewV1 } from '@/types/proxy-view'

import { CsIcon, type IconName } from './icons'
import {
  profileQuota,
  reverseChains,
  splitSpeed,
  useSurgeChinese,
  useSurgeText,
} from './text'
import { LatencyPill, ModeSegmented, SurgeTopbar, TopbarToggles } from './ui'

const RANGES: SkinTrafficRange[] = ['1m', '5m', '1h']
const MAX_SPARK_POINTS = 180
const POLICY_ICONS: IconName[] = ['globe', 'star', 'terminal', 'code', 'rules']

const decimateSpark = (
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

const buildSeries = (
  points: readonly ITrafficDataPoint[],
  selector: 'up' | 'down',
  max: number,
) => {
  if (points.length < 2 || max <= 0) return { line: '', area: '' }
  const baseline = 86
  const top = 8
  const stepX = 920 / (points.length - 1)
  const segments = new Array<string>(points.length)
  for (let index = 0; index < points.length; index += 1) {
    const ratio = Math.max(0, points[index][selector]) / max
    const x = index * stepX
    const y = baseline - ratio * (baseline - top)
    segments[index] =
      `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }
  const line = segments.join(' ')
  return { line, area: `${line} L920,${baseline} L0,${baseline} Z` }
}

const latestPoint = (points: readonly ITrafficDataPoint[]) =>
  points.length > 0 ? points[points.length - 1] : undefined

const selectRecentTop5 = (
  connections: readonly IConnectionsItem[],
): IConnectionsItem[] => {
  const top: Array<{ item: IConnectionsItem; ts: number }> = []
  for (let i = 0; i < connections.length; i += 1) {
    const item = connections[i]
    const ts = parseTimestampMs(item.start)
    if (top.length < 5) {
      top.push({ item, ts })
      let idx = top.length - 1
      while (idx > 0 && top[idx].ts > top[idx - 1].ts) {
        const tmp = top[idx - 1]
        top[idx - 1] = top[idx]
        top[idx] = tmp
        idx -= 1
      }
    } else if (ts > top[4].ts) {
      top[4] = { item, ts }
      let idx = 4
      while (idx > 0 && top[idx].ts > top[idx - 1].ts) {
        const tmp = top[idx - 1]
        top[idx - 1] = top[idx]
        top[idx] = tmp
        idx -= 1
      }
    }
  }
  return top.map((entry) => entry.item)
}

const CopyableValue = memo(({ value }: { value: string }) => {
  const text = useSurgeText()
  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value)
      showNotice.success(text('已复制到剪贴板', 'Copied to clipboard'), 1500)
    } catch (error) {
      showNotice.error(error)
    }
  }, [text, value])
  return (
    <button
      type="button"
      className="cs-kv-val cs-copyable"
      title={text('点击复制', 'Click to copy')}
      onClick={() => {
        void onCopy()
      }}
    >
      <span className="cs-kv-text">{value}</span>
    </button>
  )
})

const PolicyRow = memo(
  ({
    entry,
    proxyView,
    accent,
    icon,
    zh,
    onOpen,
  }: {
    entry: SkinProxyGroup
    proxyView: ProxyViewV1 | undefined
    accent: boolean
    icon: IconName
    zh: boolean
    onOpen: () => void
  }) => {
    const { group, members } = entry
    const currentNode = resolveSkinCurrentNode(proxyView, group)
    const delayValue = useGroupDelays(
      currentNode?.groupName ?? '',
      currentNode?.member,
      false,
    )
    const delay = typeof delayValue === 'number' ? delayValue : -1
    const region = extractRegionCode(currentNode?.name ?? '')

    return (
      <button
        type="button"
        className="cs-list-row cs-clickable"
        onClick={onOpen}
      >
        <span className="cs-row-main">
          <span className={`cs-policy-icon${accent ? ' cs-accent' : ''}`}>
            <CsIcon name={icon} />
          </span>
          <span className="cs-row-text">
            <span className="cs-row-title">{group.name}</span>
            <span className="cs-row-sub">
              {zh ? groupTypeZh(group.type) : group.type} ·{' '}
              {zh ? `${members.length} 个节点` : `${members.length} nodes`}
            </span>
          </span>
        </span>
        <span className="cs-row-right">
          <span className="cs-node-inline">
            {region ? <span className="cs-region-code">{region}</span> : null}
            <span className="cs-node-name">
              {currentNode?.name ?? (zh ? '未选择' : 'Unselected')}
            </span>
          </span>
          <LatencyPill delayMs={delay} zh={zh} />
        </span>
      </button>
    )
  },
)

const TrafficChart = memo(
  ({
    history,
    peak,
  }: {
    history: readonly ITrafficDataPoint[]
    peak: number
  }) => {
    const text = useSurgeText()
    const { down, up } = useMemo(() => {
      const sampled = decimateSpark(history, MAX_SPARK_POINTS)
      return {
        down: buildSeries(sampled, 'down', peak),
        up: buildSeries(sampled, 'up', peak),
      }
    }, [history, peak])
    const latest = latestPoint(history)
    const dotOffset = (value: number) => {
      if (peak <= 0) return 86
      const ratio = Math.min(1, Math.max(0, value / peak))
      return Math.round(86 - ratio * 78)
    }
    return (
      <div className="cs-chart-wrap">
        <div className="cs-chart-stage">
          <svg
            className="cs-spark-svg"
            viewBox="0 0 920 92"
            preserveAspectRatio="none"
          >
            <title>{text('实时流量波形', 'Live traffic waveform')}</title>
            <defs>
              <linearGradient id="csDlWash" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--accent)"
                  stopOpacity="0.14"
                />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="csUlWash" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--green)" stopOpacity="0.1" />
                <stop offset="100%" stopColor="var(--green)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1="10"
              x2="920"
              y2="10"
              stroke="var(--border-subtle)"
              strokeDasharray="3 4"
            />
            <line
              x1="0"
              y1="48"
              x2="920"
              y2="48"
              stroke="var(--border-subtle)"
              strokeDasharray="3 4"
            />
            <line
              x1="0"
              y1="86"
              x2="920"
              y2="86"
              stroke="var(--border-hairline)"
            />
            {down.area ? <path d={down.area} fill="url(#csDlWash)" /> : null}
            {down.line ? (
              <path
                d={down.line}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            {up.area ? <path d={up.area} fill="url(#csUlWash)" /> : null}
            {up.line ? (
              <path
                d={up.line}
                fill="none"
                stroke="var(--green)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeOpacity="0.82"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          <span
            className="cs-live-dot-dl"
            style={{ top: dotOffset(latest?.down ?? 0) }}
          />
          <span
            className="cs-live-dot-ul"
            style={{ top: dotOffset(latest?.up ?? 0) }}
          />
          <div className="cs-chart-axis">
            <span>{formatBytes(peak)}/s</span>
            <span>{formatBytes(peak / 2)}/s</span>
            <span>0</span>
          </div>
        </div>
      </div>
    )
  },
)

const ActiveConnectionsFootStat = () => {
  const text = useSurgeText()
  const connections = useSkinConnectionSummary(true)
  return (
    <div className="cs-foot-stat">
      <span className="cs-foot-label">
        {text('活跃连接', 'Active connections')}
      </span>
      <span className="cs-foot-val">
        {connections.activeCount}
        <span>
          TCP {connections.tcpCount} · UDP {connections.udpCount}
        </span>
      </span>
    </div>
  )
}

const MemoryUptimeFootStat = () => {
  const text = useSurgeText()
  const pageVisible = useSkinPageVisible()
  const { response: memoryResponse } = useMemoryData({ enabled: pageVisible })
  const uptimeMs = useAppUptime(pageVisible)
  const inuse = pageVisible ? (memoryResponse.data?.inuse ?? 0) : 0
  return (
    <div className="cs-foot-stat">
      <span className="cs-foot-label">
        {text('内核内存 · 运行时长', 'Memory · Uptime')}
      </span>
      <span className="cs-foot-val">
        {formatBytes(inuse)}
        <span>{formatUptime(uptimeMs)}</span>
      </span>
    </div>
  )
}

const TelemetryPanel = () => {
  const text = useSurgeText()
  const {
    traffic,
    trafficRange,
    setTrafficRange,
    trafficHistory,
    trafficPeak,
  } = useSkinTrafficTelemetry(true)

  const downHero = splitSpeed(traffic.down)
  const upHero = splitSpeed(traffic.up)
  const peak = Math.max(trafficPeak.down, trafficPeak.up)

  return (
    <section className="cs-panel">
      <div className="cs-telemetry-head">
        <div className="cs-speed-hero-group">
          <div className="cs-speed-hero-item">
            <span className="cs-speed-dir">
              <span
                className="cs-dir-dot"
                style={{ background: 'var(--accent)' }}
              />
              {text('下载', 'Download')}
            </span>
            <span className="cs-speed-num">
              {downHero.value}
              <span className="cs-speed-unit">{downHero.unit}</span>
            </span>
          </div>
          <div className="cs-speed-hero-item">
            <span className="cs-speed-dir">
              <span
                className="cs-dir-dot"
                style={{ background: 'var(--green)' }}
              />
              {text('上传', 'Upload')}
            </span>
            <span className="cs-speed-num cs-secondary">
              {upHero.value}
              <span className="cs-speed-unit">{upHero.unit}</span>
            </span>
          </div>
        </div>
        <div className="cs-range-pills">
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              className={`cs-range-btn${trafficRange === range ? ' cs-active' : ''}`}
              onClick={() => setTrafficRange(range)}
            >
              {range}
            </button>
          ))}
        </div>
      </div>
      <TrafficChart history={trafficHistory} peak={peak} />
      <div className="cs-telemetry-footer">
        <div className="cs-foot-stat">
          <span className="cs-foot-label">
            {text('本次下载', 'Downloaded')}
          </span>
          <span className="cs-foot-val">
            {formatBytes(traffic.downTotal ?? 0)}
            <span>
              {text('峰值', 'Peak')} {formatBytes(trafficPeak.down)}/s
            </span>
          </span>
        </div>
        <div className="cs-foot-stat">
          <span className="cs-foot-label">{text('本次上传', 'Uploaded')}</span>
          <span className="cs-foot-val">
            {formatBytes(traffic.upTotal ?? 0)}
            <span>
              {text('峰值', 'Peak')} {formatBytes(trafficPeak.up)}/s
            </span>
          </span>
        </div>
        <ActiveConnectionsFootStat />
        <MemoryUptimeFootStat />
      </div>
    </section>
  )
}

const PolicyGroupsPanel = () => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const navigate = useNavigate()
  const { groups, proxyView, currentMode, testGroupDelay } = useSkinProxies()

  const policyRows = useMemo(() => groups.slice(0, 5), [groups])
  const openProxies = useCallback(() => {
    void navigate(navigationItems.proxies.path)
  }, [navigate])

  return (
    <section className="cs-panel">
      <div className="cs-panel-header">
        <span className="cs-panel-title">
          {text('核心策略组', 'Policy groups')}
        </span>
        <div className="cs-panel-meta">
          <button
            type="button"
            className="cs-ghost-btn"
            disabled={groups.length === 0}
            onClick={() => {
              for (const entry of groups) {
                void testGroupDelay(entry.group.name)
              }
            }}
          >
            <CsIcon name="bolt" size={12} strokeWidth={2} />
            {text('延迟测速', 'Latency test')}
          </button>
          <button
            type="button"
            className="cs-action-link"
            onClick={openProxies}
          >
            {text('管理全部 →', 'Manage all →')}
          </button>
        </div>
      </div>
      {policyRows.length > 0 ? (
        <div className="cs-policy-list">
          {policyRows.map((entry, index) => (
            <PolicyRow
              key={entry.group.name}
              entry={entry}
              proxyView={proxyView}
              accent={index === 0}
              icon={POLICY_ICONS[index] ?? 'globe'}
              zh={zh}
              onOpen={openProxies}
            />
          ))}
        </div>
      ) : (
        <div className="cs-empty">
          <span className="cs-empty-title">
            {currentMode === 'direct'
              ? text(
                  '直连模式下不分流策略组',
                  'Policy groups stay idle in direct mode',
                )
              : text('暂无可用策略组', 'No policy groups available')}
          </span>
          <span>
            {text(
              '切换代理模式或检查内核配置后重试',
              'Switch the proxy mode or check the core configuration',
            )}
          </span>
        </div>
      )}
    </section>
  )
}

const UptimeKvText = () => {
  const pageVisible = useSkinPageVisible()
  const uptimeMs = useAppUptime(pageVisible)
  return <span className="cs-kv-text">{formatUptime(uptimeMs)}</span>
}

const ExitSubscriptionPanel = () => {
  const text = useSurgeText()
  const [updating, setUpdating] = useState(false)
  const { current: activeProfile } = useProfiles()
  const mixedPort = useDisplayedMixedPort()
  const { clashInfo } = useClashInfo()
  const { systemProxyAddress } = useSystemData()
  const { indicator: systemProxyEnabled } = useSystemProxyState()
  const { currentMode } = useClashModeController()
  const { rules } = useRulesData()
  const { version: coreVersion } = useClash()

  const quota = profileQuota(activeProfile)

  const onUpdateProfile = async () => {
    const uid = activeProfile?.uid
    if (!uid || updating) return
    setUpdating(true)
    try {
      const result = await mutate(() => updateProfile(uid), {
        id: `update-profile:${uid}`,
        errorNotice: false,
        revalidate: [['getProfiles']],
      })
      if (result.ok) {
        showNotice.success(text('订阅已更新', 'Profile updated'), 1800)
      }
    } catch (error) {
      showNotice.error(error)
    } finally {
      setUpdating(false)
    }
  }

  return (
    <section className="cs-panel">
      <div className="cs-panel-header">
        <span className="cs-panel-title">
          {text('出口与订阅', 'Exit & subscription')}
        </span>
        <button
          type="button"
          className="cs-ghost-btn"
          disabled={!activeProfile?.uid || updating}
          onClick={() => {
            void onUpdateProfile()
          }}
        >
          <CsIcon name="refresh" size={12} strokeWidth={1.9} />
          {text('更新订阅', 'Update')}
        </button>
      </div>
      <div className="cs-quota-block">
        <div className="cs-quota-head">
          <span className="cs-quota-name">
            {activeProfile?.name ?? text('未选择配置', 'No profile')}
          </span>
          <span className="cs-quota-pct">
            {quota
              ? text(`已用 ${quota.percent}%`, `${quota.percent}% used`)
              : text('无流量信息', 'No quota')}
          </span>
        </div>
        <div className="cs-quota-track">
          <div
            className="cs-quota-fill"
            style={{ width: `${quota?.percent ?? 0}%` }}
          />
        </div>
        <div className="cs-quota-caption">
          <span>
            {quota
              ? `${formatBytes(quota.used)} / ${formatBytes(quota.total)}`
              : '--'}
          </span>
          <span>
            {quota
              ? quota.expireDays !== null
                ? text(
                    `${quota.expireDays} 天后到期`,
                    `expires in ${quota.expireDays}d`,
                  )
                : text('长期有效', 'No expiry')
              : '--'}
          </span>
        </div>
      </div>
      <div className="cs-kv-list">
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {text('混合代理端口', 'Mixed port')}
          </span>
          <CopyableValue value={`127.0.0.1:${mixedPort}`} />
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">{text('内核版本', 'Core version')}</span>
          <CopyableValue value={coreVersion} />
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">{text('运行时长', 'Uptime')}</span>
          <span className="cs-kv-val">
            <UptimeKvText />
          </span>
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {text('系统代理地址', 'System proxy')}
          </span>
          <CopyableValue
            value={
              systemProxyAddress ||
              `127.0.0.1:${clashInfo?.mixed_port ?? mixedPort}`
            }
          />
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">{text('运行模式', 'Running mode')}</span>
          <span className="cs-kv-val">
            <span className="cs-kv-text">
              {systemProxyEnabled
                ? text('系统代理已开启', 'System proxy on')
                : text('系统代理已关闭', 'System proxy off')}
              {' · '}
              {currentMode
                ? text(
                    currentMode === 'rule'
                      ? '规则'
                      : currentMode === 'global'
                        ? '全局'
                        : '直连',
                    currentMode,
                  )
                : '--'}
            </span>
          </span>
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {text('分流规则集', 'Routing rules')}
          </span>
          <span className="cs-kv-val">
            <span className="cs-kv-text">
              {rules.length.toLocaleString()} {text('条', 'rules')}
            </span>
          </span>
        </div>
      </div>
    </section>
  )
}

const RecentConnectionsPanel = () => {
  const text = useSurgeText()
  const navigate = useNavigate()
  const pageVisible = useSkinPageVisible()
  const { response } = useConnectionData({ enabled: pageVisible })
  const activeConnections = response.data.activeConnections

  const recentConnections = useMemo(
    () => selectRecentTop5(activeConnections),
    [activeConnections],
  )

  return (
    <section className="cs-panel">
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {text('最近活跃请求', 'Recent connections')}
        </span>
        <button
          type="button"
          className="cs-action-link"
          onClick={() => navigate(navigationItems.connections.path)}
        >
          {text(
            `查看全部 ${activeConnections.length} 条连接 →`,
            `View all ${activeConnections.length} connections →`,
          )}
        </button>
      </div>
      {recentConnections.length > 0 ? (
        <table className="cs-conn-table">
          <thead>
            <tr>
              <th>{text('目标主机', 'Destination')}</th>
              <th>{text('进程', 'Process')}</th>
              <th>{text('命中规则', 'Rule')}</th>
              <th>{text('出站链路', 'Outbound')}</th>
              <th style={{ textAlign: 'right' }}>{text('流量', 'Traffic')}</th>
            </tr>
          </thead>
          <tbody>
            {recentConnections.map((connection) => {
              const host = connectionHost(connection)
              const outbound = classifyConnectionOutbound(connection.chains)
              const ordered = reverseChains(connection.chains)
              const exitNode = connection.chains[0]
              const region = extractRegionCode(exitNode ?? '')
              const total =
                (connection.upload ?? 0) + (connection.download ?? 0)
              return (
                <tr key={connection.id}>
                  <td className="cs-mono" style={{ fontWeight: 500 }}>
                    {connection.metadata.destinationPort
                      ? `${host}:${connection.metadata.destinationPort}`
                      : host}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {connection.metadata.process || '--'}
                  </td>
                  <td className="cs-rule-text">{connection.rule || '--'}</td>
                  <td>
                    <span
                      className={`cs-route-pill${outbound === 'direct' ? ' cs-direct' : outbound === 'reject' ? ' cs-reject' : ''}`}
                    >
                      {outbound === 'proxy' && region ? (
                        <span className="cs-region-code">{region}</span>
                      ) : null}
                      {outbound === 'direct'
                        ? 'DIRECT'
                        : outbound === 'reject'
                          ? 'REJECT'
                          : ordered.join(' → ') || '--'}
                    </span>
                  </td>
                  <td
                    className="cs-mono"
                    style={{
                      textAlign: 'right',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {formatBytes(total)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <div className="cs-empty">
          <span className="cs-empty-title">
            {text('当前没有活跃连接', 'No active connections')}
          </span>
          <span>
            {text(
              '新流量通过内核转发后会实时出现在这里',
              'Live traffic appears here as soon as the core routes it',
            )}
          </span>
        </div>
      )}
    </section>
  )
}

const HomeTopbar = () => {
  const text = useSurgeText()
  const { runningMode, isServiceMode } = useSystemState()

  const statusLabel = isServiceMode
    ? text('服务模式运行中', 'Service mode active')
    : runningMode === 'Sidecar'
      ? text('普通模式运行中', 'Sidecar mode active')
      : text('内核未运行', 'Core inactive')

  return (
    <SurgeTopbar title={text('概览', 'Overview')} meta={statusLabel}>
      <ModeSegmented />
      <span className="cs-topbar-divider" />
      <TopbarToggles />
    </SurgeTopbar>
  )
}

export const Home = () => (
  <>
    <HomeTopbar />
    <div className="cs-workspace">
      <TelemetryPanel />
      <div className="cs-split-two">
        <PolicyGroupsPanel />
        <ExitSubscriptionPanel />
      </div>
      <RecentConnectionsPanel />
    </div>
  </>
)
