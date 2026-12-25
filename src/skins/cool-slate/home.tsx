import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'

import { useClash } from '@/hooks/use-clash'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useGroupDelays } from '@/hooks/use-group-delays'
import { useVisibility } from '@/hooks/use-visibility'
import { navigationItems } from '@/pages/_navigation-meta'
import {
  useRulesData,
  useProxiesData,
  useSystemData,
} from '@/providers/app-data-context'
import { updateProfile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import {
  classifyConnectionOutbound,
  connectionHost,
} from '@/skins/shared/connection-summary'
import { resolveSkinCurrentNode } from '@/skins/shared/current-node'
import {
  extractRegionCode,
  formatBytes,
  formatUptime,
} from '@/skins/shared/format'
import { groupTypeZh } from '@/skins/shared/labels'
import type { SkinProxyGroup } from '@/skins/shared/proxy-groups'
import { useSkinProxies } from '@/skins/shared/use-skin-proxies'
import {
  useSkinTelemetry,
  type SkinTrafficRange,
} from '@/skins/shared/use-skin-telemetry'

import { CsIcon, type IconName } from './icons'
import { profileQuota, reverseChains, splitSpeed, useSurgeText } from './text'
import { LatencyPill, ModeSegmented, SurgeTopbar, TopbarToggles } from './ui'

const RANGES: SkinTrafficRange[] = ['1m', '5m', '1h']

const buildSeries = (
  points: readonly ITrafficDataPoint[],
  selector: 'up' | 'down',
  max: number,
) => {
  if (points.length < 2 || max <= 0) return { line: '', area: '' }
  const baseline = 86
  const top = 8
  const stepX = 920 / (points.length - 1)
  const segments = points.map((point, index) => {
    const ratio = Math.max(0, point[selector]) / max
    const x = index * stepX
    const y = baseline - ratio * (baseline - top)
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  })
  const line = segments.join(' ')
  return { line, area: `${line} L920,${baseline} L0,${baseline} Z` }
}

const latestPoint = (points: readonly ITrafficDataPoint[]) =>
  points.length > 0 ? points[points.length - 1] : undefined

const CopyableValue = ({ value }: { value: string }) => {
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
}

const PolicyRow = ({
  entry,
  accent,
  icon,
  onOpen,
}: {
  entry: SkinProxyGroup
  accent: boolean
  icon: IconName
  onOpen: () => void
}) => {
  const text = useSurgeText()
  const { group, members } = entry
  const { proxyView } = useProxiesData(false)
  const currentNode = resolveSkinCurrentNode(proxyView, group)
  const delayValue = useGroupDelays(
    currentNode?.groupName ?? '',
    currentNode?.member,
    false,
  )
  const delay = typeof delayValue === 'number' ? delayValue : -1
  const region = extractRegionCode(currentNode?.name ?? '')

  return (
    <button type="button" className="cs-list-row cs-clickable" onClick={onOpen}>
      <span className="cs-row-main">
        <span className={`cs-policy-icon${accent ? ' cs-accent' : ''}`}>
          <CsIcon name={icon} />
        </span>
        <span className="cs-row-text">
          <span className="cs-row-title">{group.name}</span>
          <span className="cs-row-sub">
            {text(groupTypeZh(group.type), group.type)} ·{' '}
            {text(`${members.length} 个节点`, `${members.length} nodes`)}
          </span>
        </span>
      </span>
      <span className="cs-row-right">
        <span className="cs-node-inline">
          {region ? <span className="cs-region-code">{region}</span> : null}
          <span className="cs-node-name">
            {currentNode?.name ?? text('未选择', 'Unselected')}
          </span>
        </span>
        <LatencyPill delayMs={delay} />
      </span>
    </button>
  )
}

const TrafficChart = ({
  history,
  peak,
}: {
  history: readonly ITrafficDataPoint[]
  peak: number
}) => {
  const text = useSurgeText()
  const down = buildSeries(history, 'down', peak)
  const up = buildSeries(history, 'up', peak)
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
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" />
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
}

export const Home = () => {
  const text = useSurgeText()
  const navigate = useNavigate()
  const pageVisible = useVisibility()
  const [updating, setUpdating] = useState(false)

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
    isServiceMode,
    activeProfile,
    mixedPort,
    clashInfo,
    systemProxyEnabled,
    currentMode,
  } = useSkinTelemetry({
    includeMemory: true,
    includeConnections: true,
    includeTrafficHistory: true,
    includeUptime: true,
  })
  const { groups, testGroupDelay } = useSkinProxies()
  const { response } = useConnectionData({
    enabled: pageVisible,
  })
  const { data: connectionData } = response
  const { systemProxyAddress } = useSystemData()
  const { rules } = useRulesData()
  const { version: coreVersion } = useClash()

  const downHero = splitSpeed(traffic.down)
  const upHero = splitSpeed(traffic.up)
  const quota = profileQuota(activeProfile)
  const peak = Math.max(trafficPeak.down, trafficPeak.up)
  const history = trafficHistory

  const recentConnections = useMemo(
    () =>
      [...connectionData.activeConnections]
        .sort(
          (left, right) =>
            (Date.parse(right.start || '') || 0) -
            (Date.parse(left.start || '') || 0),
        )
        .slice(0, 5),
    [connectionData.activeConnections],
  )

  const policyRows = groups.slice(0, 5)
  const policyIcons: IconName[] = ['globe', 'star', 'terminal', 'code', 'rules']

  const statusLabel = isServiceMode
    ? text('服务模式运行中', 'Service mode active')
    : runningMode === 'Sidecar'
      ? text('普通模式运行中', 'Sidecar mode active')
      : text('内核未运行', 'Core inactive')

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
    <>
      <SurgeTopbar title={text('概览', 'Overview')} meta={statusLabel}>
        <ModeSegmented />
        <span className="cs-topbar-divider" />
        <TopbarToggles />
      </SurgeTopbar>

      <div className="cs-workspace">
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
          <TrafficChart history={history} peak={peak} />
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
              <span className="cs-foot-label">
                {text('本次上传', 'Uploaded')}
              </span>
              <span className="cs-foot-val">
                {formatBytes(traffic.upTotal ?? 0)}
                <span>
                  {text('峰值', 'Peak')} {formatBytes(trafficPeak.up)}/s
                </span>
              </span>
            </div>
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
            <div className="cs-foot-stat">
              <span className="cs-foot-label">
                {text('内核内存 · 运行时长', 'Memory · Uptime')}
              </span>
              <span className="cs-foot-val">
                {formatBytes(memory.inuse)}
                <span>{formatUptime(uptimeMs)}</span>
              </span>
            </div>
          </div>
        </section>

        <div className="cs-split-two">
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
                  onClick={() => navigate(navigationItems.proxies.path)}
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
                    accent={index === 0}
                    icon={policyIcons[index] ?? 'globe'}
                    onOpen={() => navigate(navigationItems.proxies.path)}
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
                <span className="cs-kv-key">
                  {text('内核版本', 'Core version')}
                </span>
                <CopyableValue value={coreVersion} />
              </div>
              <div className="cs-kv-row">
                <span className="cs-kv-key">{text('运行时长', 'Uptime')}</span>
                <span className="cs-kv-val">
                  <span className="cs-kv-text">{formatUptime(uptimeMs)}</span>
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
                <span className="cs-kv-key">
                  {text('运行模式', 'Running mode')}
                </span>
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
        </div>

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
                `查看全部 ${connections.activeCount} 条连接 →`,
                `View all ${connections.activeCount} connections →`,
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
                  <th style={{ textAlign: 'right' }}>
                    {text('流量', 'Traffic')}
                  </th>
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
                      <td className="cs-rule-text">
                        {connection.rule || '--'}
                      </td>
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
      </div>
    </>
  )
}
