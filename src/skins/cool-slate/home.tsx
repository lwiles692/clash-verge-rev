import {
  DragDropProvider,
  PointerSensor,
  type DragEndEvent,
} from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { VirtualList, type VirtualListHandle } from '@/components/base'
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
import { restartCore, updateProfile } from '@/services/cmds'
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
import { groupTypeLabel } from '@/skins/shared/labels'
import {
  isTestableMember,
  selectableGroup,
  type SkinProxyGroup,
} from '@/skins/shared/proxy-groups'
import { SkinHomeCardsModal } from '@/skins/shared/skin-home-cards-modal'
import { SkinMenu } from '@/skins/shared/skin-menu'
import { SkinTestFormModal } from '@/skins/shared/skin-test-form-modal'
import { useHomeCards } from '@/skins/shared/use-home-cards'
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
  isIdleChain,
  isInteractableMember,
  type ProxyViewV1,
  type ResolvedProxyMember,
} from '@/types/proxy-view'
import { compareByDelay } from '@/utils/delay'
import { openExternalUrl } from '@/utils/open-external-url'

import { CsIcon, type IconName } from './icons'
import { profileQuota, reverseChains, splitSpeed } from './text'
import {
  CsModal,
  LatencyPill,
  ModeSegmented,
  SurgeTopbar,
  TopbarToggles,
} from './ui'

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
  const { t } = useTranslation()
  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value)
      showNotice.success(t('skin.coolSlate.copiedToClipboard'), 1500)
    } catch (error) {
      showNotice.error(error)
    }
  }, [t, value])
  return (
    <button
      type="button"
      className="cs-kv-val cs-copyable"
      title={t('skin.coolSlate.clickToCopy')}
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
    open,
    onToggleMenu,
  }: {
    entry: SkinProxyGroup
    proxyView: ProxyViewV1 | undefined
    accent: boolean
    icon: IconName
    open: boolean
    onToggleMenu: (anchor: HTMLButtonElement) => void
  }) => {
    const { t } = useTranslation()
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
        className={`cs-list-row cs-clickable${open ? ' cs-selected' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => onToggleMenu(event.currentTarget)}
      >
        <span className="cs-row-main">
          <span className={`cs-policy-icon${accent ? ' cs-accent' : ''}`}>
            <CsIcon name={icon} />
          </span>
          <span className="cs-row-text">
            <span className="cs-row-title">{group.name}</span>
            <span className="cs-row-sub">
              {groupTypeLabel(group.type, t)} ·{' '}
              {members.length === 1
                ? t('skin.common.nodeListOne')
                : t('skin.common.nodeList', { n: members.length })}
            </span>
          </span>
        </span>
        <span className="cs-row-right">
          <span className="cs-node-inline">
            {region ? <span className="cs-region-code">{region}</span> : null}
            <span className="cs-node-name">
              {currentNode?.name ?? t('skin.common.unselected')}
            </span>
          </span>
          <LatencyPill delayMs={delay} />
        </span>
      </button>
    )
  },
)

const POLICY_MENU_VIRTUALIZE_THRESHOLD = 40
const POLICY_MENU_ROW_HEIGHT = 32

type PolicySortKey = 'default' | 'delay' | 'name'

const PolicyGroupMenu = ({
  menu,
  entry,
  timeout,
  delayOf,
  isGroupTesting,
  isNodeTesting,
  onTestGroup,
  onSelectNode,
  onClose,
}: {
  menu: { name: string; x: number; y: number; anchor: HTMLButtonElement }
  entry: SkinProxyGroup
  timeout: number
  delayOf: (name: string, member: ResolvedProxyMember) => number
  isGroupTesting: (name: string) => boolean
  isNodeTesting: (name: string, member: ResolvedProxyMember) => boolean
  onTestGroup: (name: string) => void
  onSelectNode: (groupName: string, proxyName: string, fixed?: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const listRef = useRef<VirtualListHandle>(null)
  const [sort, setSort] = useState<PolicySortKey>('default')
  const { group, members } = entry
  const groupSelectable = selectableGroup(group.type)
  const groupTesting = isGroupTesting(group.name)
  const canTestGroup = useMemo(
    () => members.some(({ member }) => isTestableMember(member)),
    [members],
  )

  const sortedMembers = useMemo(() => {
    if (sort === 'default') return members
    const copy = members.slice()
    if (sort === 'name') {
      copy.sort((a, b) => a.member.ref.name.localeCompare(b.member.ref.name))
    } else {
      copy.sort((a, b) =>
        compareByDelay(
          delayOf(group.name, a.member),
          delayOf(group.name, b.member),
          timeout,
        ),
      )
    }
    return copy
  }, [delayOf, group.name, members, sort, timeout])
  const virtualized = sortedMembers.length > POLICY_MENU_VIRTUALIZE_THRESHOLD

  useEffect(() => {
    if (!virtualized || !group.now) return
    const selectedIndex = sortedMembers.findIndex(
      ({ member }) => member.ref.name === group.now,
    )
    if (selectedIndex > 0) {
      listRef.current?.scrollToIndex(selectedIndex, { align: 'center' })
    }
  }, [group.now, sortedMembers, virtualized])

  const renderMember = (entryIndex: number) => {
    const { member, index } = sortedMembers[entryIndex]
    const name = member.ref.name
    const checked = group.now === name
    return (
      <button
        type="button"
        className="cs-policy-member"
        key={index}
        role="menuitemradio"
        aria-checked={checked}
        disabled={
          !groupSelectable ||
          !isInteractableMember(member) ||
          isIdleChain(member)
        }
        onClick={() => {
          onSelectNode(group.name, name, group.fixed)
          onClose()
        }}
      >
        <span>{checked ? '✓' : ''}</span>
        <span title={name}>{name}</span>
        <LatencyPill
          delayMs={delayOf(group.name, member)}
          timeout={timeout}
          testing={groupTesting || isNodeTesting(group.name, member)}
        />
      </button>
    )
  }

  return (
    <SkinMenu position={menu} below close={onClose}>
      <button
        type="button"
        role="menuitem"
        className="cs-policy-test"
        disabled={groupTesting || !canTestGroup}
        onClick={() => onTestGroup(group.name)}
      >
        <CsIcon name="bolt" size={14} />
        {groupTesting ? t('skin.common.testing') : t('skin.common.latencyTest')}
      </button>
      <div className="cs-policy-menu-bar">
        <div className="cs-segmented">
          {(['default', 'delay', 'name'] as const).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={sort === key}
              className={'cs-seg-btn' + (sort === key ? ' cs-active' : '')}
              onClick={() => setSort(key)}
            >
              {key === 'default'
                ? t('skin.coolSlate.default')
                : key === 'delay'
                  ? t('skin.coolSlate.latency')
                  : t('skin.common.name')}
            </button>
          ))}
        </div>
      </div>
      <hr />
      {virtualized ? (
        <VirtualList
          ref={listRef}
          count={sortedMembers.length}
          estimateSize={POLICY_MENU_ROW_HEIGHT}
          fixedSize
          overscan={8}
          getItemKey={(i) => sortedMembers[i].index}
          renderItem={renderMember}
          style={{
            height: Math.min(
              360,
              sortedMembers.length * POLICY_MENU_ROW_HEIGHT,
            ),
            minHeight: 0,
          }}
        />
      ) : (
        sortedMembers.map((_, idx) => renderMember(idx))
      )}
    </SkinMenu>
  )
}

const TrafficChart = memo(
  ({
    history,
    peak,
  }: {
    history: readonly ITrafficDataPoint[]
    peak: number
  }) => {
    const { t } = useTranslation()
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
            <title>{t('skin.coolSlate.liveTrafficWaveform')}</title>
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
  const { t } = useTranslation()
  const connections = useSkinConnectionSummary(true)
  return (
    <div className="cs-foot-stat">
      <span className="cs-foot-label">
        {t('skin.coolSlate.activeConnections')}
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
  const { t } = useTranslation()
  const pageVisible = useSkinPageVisible()
  const { response: memoryResponse } = useMemoryData({ enabled: pageVisible })
  const uptimeMs = useAppUptime(pageVisible)
  const inuse = pageVisible ? (memoryResponse.data?.inuse ?? 0) : 0
  return (
    <div className="cs-foot-stat">
      <span className="cs-foot-label">{t('skin.coolSlate.memoryUptime')}</span>
      <span className="cs-foot-val">
        {formatBytes(inuse)}
        <span>{formatUptime(uptimeMs)}</span>
      </span>
    </div>
  )
}

const TelemetryPanel = () => {
  const { t } = useTranslation()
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
              {t('home.components.traffic.legends.download')}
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
              {t('home.components.traffic.legends.upload')}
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
            {t('skin.coolSlate.downloaded')}
          </span>
          <span className="cs-foot-val">
            {formatBytes(traffic.downTotal ?? 0)}
            <span>
              {t('skin.coolSlate.peak')} {formatBytes(trafficPeak.down)}/s
            </span>
          </span>
        </div>
        <div className="cs-foot-stat">
          <span className="cs-foot-label">{t('skin.coolSlate.uploaded')}</span>
          <span className="cs-foot-val">
            {formatBytes(traffic.upTotal ?? 0)}
            <span>
              {t('skin.coolSlate.peak')} {formatBytes(trafficPeak.up)}/s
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
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    groups,
    proxyView,
    currentMode,
    timeout,
    selectNode,
    testGroupDelay,
    isNodeTesting,
    isGroupTesting,
  } = useSkinProxies()
  const delaysByGroup = useSkinGroupDelays(groups, false)
  const [menu, setMenu] = useState<{
    name: string
    x: number
    y: number
    anchor: HTMLButtonElement
  } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuEntry = useMemo(
    () =>
      menu ? groups.find(({ group }) => group.name === menu.name) : undefined,
    [groups, menu],
  )
  const delayOf = useCallback(
    (name: string, member: ResolvedProxyMember) =>
      delaysByGroup.get(name)?.of(member) ?? -1,
    [delaysByGroup],
  )
  const toggleMenu = useCallback((name: string, anchor: HTMLButtonElement) => {
    setMenu((current) => {
      if (current?.name === name) return null
      const rect = anchor.getBoundingClientRect()
      return { name, x: rect.left, y: rect.bottom + 4, anchor }
    })
  }, [])

  const openProxies = useCallback(() => {
    void navigate(navigationItems.proxies.path)
  }, [navigate])

  return (
    <section className="cs-panel">
      <div className="cs-panel-header">
        <span className="cs-panel-title">
          {t('skin.coolSlate.policyGroups')}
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
            {t('skin.common.latencyTest')}
          </button>
          <button
            type="button"
            className="cs-action-link"
            onClick={openProxies}
          >
            {t('skin.coolSlate.manageAll')}
          </button>
        </div>
      </div>
      {groups.length > 0 ? (
        <div className="cs-policy-list">
          {groups.map((entry, index) => (
            <PolicyRow
              key={entry.group.name}
              entry={entry}
              proxyView={proxyView}
              accent={index === 0}
              icon={POLICY_ICONS[index % POLICY_ICONS.length] ?? 'globe'}
              open={menu?.name === entry.group.name}
              onToggleMenu={(anchor) => toggleMenu(entry.group.name, anchor)}
            />
          ))}
        </div>
      ) : (
        <div className="cs-empty">
          <span className="cs-empty-title">
            {currentMode === 'direct'
              ? t('skin.coolSlate.directGroupsIdle')
              : t('skin.coolSlate.noGroupsAvailable')}
          </span>
          <span>{t('skin.coolSlate.directModeHint')}</span>
        </div>
      )}
      {menu && menuEntry ? (
        <div className="cs-policy-menu-wrap">
          <PolicyGroupMenu
            menu={menu}
            entry={menuEntry}
            timeout={timeout}
            delayOf={delayOf}
            isGroupTesting={isGroupTesting}
            isNodeTesting={isNodeTesting}
            onTestGroup={(name) => {
              void testGroupDelay(name)
            }}
            onSelectNode={selectNode}
            onClose={closeMenu}
          />
        </div>
      ) : null}
    </section>
  )
}

const UptimeKvText = () => {
  const pageVisible = useSkinPageVisible()
  const uptimeMs = useAppUptime(pageVisible)
  return <span className="cs-kv-text">{formatUptime(uptimeMs)}</span>
}

const ExitSubscriptionPanel = ({
  showProfile,
  showClashInfo,
}: {
  showProfile: boolean
  showClashInfo: boolean
}) => {
  const { t } = useTranslation()
  const [updating, setUpdating] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const { current: activeProfile } = useProfiles()
  const mixedPort = useDisplayedMixedPort()
  const { clashInfo } = useClashInfo()
  const { systemProxyAddress } = useSystemData()
  const { indicator: systemProxyEnabled } = useSystemProxyState()
  const { currentMode } = useClashModeController()
  const { rules } = useRulesData()
  const { version: coreVersion } = useClash()

  const quota = profileQuota(activeProfile)

  const onRestartCore = async () => {
    if (restarting) return
    setRestarting(true)
    try {
      await mutate(() => restartCore(), {
        id: 'restart-core',
        successNotice: t(
          'settings.feedback.notifications.clash.restartSuccess',
        ),
      })
    } catch {
    } finally {
      setRestarting(false)
    }
  }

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
        showNotice.success(t('skin.coolSlate.profileUpdated'), 1800)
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
          {t('skin.coolSlate.exitSubscription')}
        </span>
        <div className="cs-panel-meta">
          {showProfile && activeProfile?.home ? (
            <button
              type="button"
              className="cs-ghost-btn cs-icon-only"
              title={t('profiles.components.menu.home')}
              aria-label={t('profiles.components.menu.home')}
              onClick={() => {
                const url = activeProfile?.home
                if (url) void openExternalUrl(url).catch(showNotice.error)
              }}
            >
              <CsIcon name="link" size={12} strokeWidth={1.9} />
            </button>
          ) : null}
          {showClashInfo ? (
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={restarting}
              onClick={() => {
                void onRestartCore()
              }}
            >
              <CsIcon name="restart" size={12} strokeWidth={1.9} />
              {restarting
                ? t('skin.coolSlate.restarting')
                : t('proxies.page.empty.actions.restartCore')}
            </button>
          ) : null}
          {showProfile ? (
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={!activeProfile?.uid || updating}
              onClick={() => {
                void onUpdateProfile()
              }}
            >
              <CsIcon name="refresh" size={12} strokeWidth={1.9} />
              {t('settings.modals.update.actions.update')}
            </button>
          ) : null}
        </div>
      </div>
      {showProfile ? (
        <div className="cs-quota-block">
          <div className="cs-quota-head">
            <span className="cs-quota-name">
              {activeProfile?.name ?? t('skin.common.profilesSubtitleEmpty')}
            </span>
            <span className="cs-quota-pct">
              {quota
                ? t('skin.common.usedPercent', { n: quota.percent })
                : t('skin.coolSlate.noQuota')}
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
                  ? t('skin.helpers.expiresIn', { n: quota.expireDays })
                  : t('skin.coolSlate.noExpiry')
                : '--'}
            </span>
          </div>
        </div>
      ) : null}
      {showClashInfo ? (
        <div className="cs-kv-list">
          <div className="cs-kv-row">
            <span className="cs-kv-key">
              {t('home.components.clashInfo.fields.mixedPort')}
            </span>
            <CopyableValue value={`127.0.0.1:${mixedPort}`} />
          </div>
          <div className="cs-kv-row">
            <span className="cs-kv-key">
              {t('home.components.clashInfo.fields.coreVersion')}
            </span>
            <CopyableValue value={coreVersion} />
          </div>
          <div className="cs-kv-row">
            <span className="cs-kv-key">{t('skin.coolSlate.uptime')}</span>
            <span className="cs-kv-val">
              <UptimeKvText />
            </span>
          </div>
          <div className="cs-kv-row">
            <span className="cs-kv-key">
              {t('settings.sections.system.toggles.systemProxy')}
            </span>
            <CopyableValue
              value={
                systemProxyAddress ||
                `127.0.0.1:${clashInfo?.mixed_port ?? mixedPort}`
              }
            />
          </div>
          <div className="cs-kv-row">
            <span className="cs-kv-key">{t('skin.coolSlate.runningMode')}</span>
            <span className="cs-kv-val">
              <span className="cs-kv-text">
                {systemProxyEnabled
                  ? t('skin.coolSlate.sysProxyOn')
                  : t('skin.common.sysProxyInactive')}
                {' · '}
                {currentMode
                  ? t(
                      currentMode === 'rule'
                        ? 'home.components.clashMode.labels.rule'
                        : currentMode === 'global'
                          ? 'home.components.clashMode.labels.global'
                          : 'home.components.clashMode.labels.direct',
                    )
                  : '--'}
              </span>
            </span>
          </div>
          <div className="cs-kv-row">
            <span className="cs-kv-key">
              {t('skin.common.viewRoutingRules')}
            </span>
            <span className="cs-kv-val">
              <span className="cs-kv-text">
                {rules.length === 1
                  ? t('skin.common.ruleCountOne')
                  : t('skin.common.ruleCount', {
                      n: rules.length.toLocaleString(),
                    })}
              </span>
            </span>
          </div>
        </div>
      ) : null}
    </section>
  )
}

const RecentConnectionsPanel = () => {
  const { t } = useTranslation()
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
          {t('skin.coolSlate.recentConnections')}
        </span>
        <button
          type="button"
          className="cs-action-link"
          onClick={() => navigate(navigationItems.connections.path)}
        >
          {t('skin.common.viewAllConnections', { n: activeConnections.length })}
        </button>
      </div>
      {recentConnections.length > 0 ? (
        <table className="cs-conn-table">
          <thead>
            <tr>
              <th>{t('connections.components.fields.host')}</th>
              <th>{t('connections.components.fields.process')}</th>
              <th>{t('home.components.clashMode.labels.rule')}</th>
              <th>{t('skin.coolSlate.outbound')}</th>
              <th style={{ textAlign: 'right' }}>
                {t('skin.coolSlate.traffic')}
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
            {t('skin.common.noActiveConnections')}
          </span>
          <span>{t('skin.coolSlate.noTrafficHint')}</span>
        </div>
      )}
    </section>
  )
}

const TestIcon = memo(({ icon }: { icon: string }) => {
  const value = icon.trim()
  const src = value.startsWith('<svg')
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`
    : value.startsWith('http') || value.startsWith('data')
      ? value
      : ''
  if (!src) {
    return (
      <span className="cs-test-icon cs-test-icon-fallback">
        <CsIcon name="globe" size={18} />
      </span>
    )
  }
  return <img className="cs-test-icon" src={src} alt="" />
})

const TestCard = ({
  item,
  index,
  delay,
  dragLabel,
  onTest,
  onEdit,
  onDelete,
}: {
  item: SkinTestItem
  index: number
  delay: number
  dragLabel: string
  onTest: () => void
  onEdit: () => void
  onDelete: () => void
}) => {
  const { t } = useTranslation()
  const [element, setElement] = useState<Element | null>(null)
  const handleRef = useRef<HTMLButtonElement | null>(null)
  const { isDragging } = useSortable({
    id: item.uid,
    index,
    element,
    handle: handleRef,
  })

  return (
    <div
      ref={setElement}
      className={`cs-test-card${isDragging ? ' cs-dragging' : ''}`}
    >
      <button
        type="button"
        className="cs-drag-handle"
        ref={handleRef}
        aria-label={dragLabel}
        title={dragLabel}
      >
        <CsIcon name="grip" size={14} />
      </button>
      <TestIcon icon={item.icon} />
      <span className="cs-test-body">
        <span className="cs-test-name" title={item.name}>
          {item.name}
        </span>
        <LatencyPill delayMs={delay} testing={delay === -2} onTest={onTest} />
      </span>
      <span className="cs-test-actions">
        <button
          type="button"
          className="cs-icon-btn cs-icon-sm"
          aria-label={t('shared.actions.edit')}
          title={t('shared.actions.edit')}
          onClick={onEdit}
        >
          <CsIcon name="pencil" size={13} />
        </button>
        <button
          type="button"
          className="cs-icon-btn cs-icon-sm cs-danger"
          aria-label={t('shared.actions.delete')}
          title={t('shared.actions.delete')}
          onClick={onDelete}
        >
          <CsIcon name="trash" size={13} />
        </button>
      </span>
    </div>
  )
}

const TestsPanel = () => {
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
  const [formTarget, setFormTarget] = useState<{ item?: SkinTestItem } | null>(
    null,
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { operation, canceled } = event
      const { source, target } = operation
      if (canceled || !target || !isSortable(source)) return
      const { index: newIndex, initialIndex: oldIndex } = source.sortable
      void reorderTests(oldIndex, newIndex)
    },
    [reorderTests],
  )

  return (
    <section className="cs-panel">
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('home.components.tests.title')}
        </span>
        <div className="cs-panel-meta">
          <button
            type="button"
            className="cs-ghost-btn"
            disabled={testingAll || testList.length === 0}
            onClick={() => {
              void testAll()
            }}
          >
            <CsIcon name="bolt" size={12} strokeWidth={2} />
            {testingAll
              ? t('skin.common.testing')
              : t('tests.page.actions.testAll')}
          </button>
          <button
            type="button"
            className="cs-ghost-btn"
            onClick={() => setFormTarget({})}
          >
            <CsIcon name="plus" size={12} strokeWidth={2} />
            {t('tests.modals.test.title.create')}
          </button>
        </div>
      </div>
      {testList.length > 0 ? (
        <DragDropProvider sensors={[PointerSensor]} onDragEnd={handleDragEnd}>
          <div className="cs-test-grid">
            {testList.map((item, index) => (
              <TestCard
                key={item.uid}
                item={item}
                index={index}
                delay={delays[item.uid] ?? -1}
                dragLabel={t('skin.common.profileDrag')}
                onTest={() => {
                  void testOne(item)
                }}
                onEdit={() => setFormTarget({ item })}
                onDelete={() => {
                  void deleteTest(item.uid)
                }}
              />
            ))}
          </div>
        </DragDropProvider>
      ) : (
        <div className="cs-empty">
          <span className="cs-empty-title">{t('skin.coolSlate.noTests')}</span>
          <span>{t('skin.coolSlate.addTargetHint')}</span>
        </div>
      )}
      {formTarget ? (
        <SkinTestFormModal
          Modal={CsModal}
          item={formTarget.item}
          onClose={() => setFormTarget(null)}
          onSave={(form) =>
            formTarget.item
              ? updateTest(formTarget.item.uid, form)
              : createTest(form)
          }
        />
      ) : null}
    </section>
  )
}

const IpInfoPanel = memo(() => {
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

  const infoRow = (label: string, value?: string) => (
    <div className="cs-kv-row">
      <span className="cs-kv-key">{label}</span>
      <span className="cs-kv-val">
        <span className="cs-kv-text">{value || '--'}</span>
      </span>
    </div>
  )

  return (
    <section className="cs-panel">
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('home.components.ipInfo.title')}
        </span>
        <div className="cs-panel-meta">
          <button
            type="button"
            className={`cs-ghost-btn${autoRefresh ? ' cs-active' : ''}`}
            aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            {t('home.components.ipInfo.labels.autoRefresh')}
            {autoRefresh
              ? countdown.type === 'countdown'
                ? ` ${countdown.remainingSeconds}s`
                : '…'
              : ''}
          </button>
          <button
            type="button"
            className="cs-ghost-btn"
            disabled={isLoading}
            onClick={() => {
              void refresh()
            }}
          >
            <CsIcon name="refresh" size={12} strokeWidth={1.9} />
            {t('shared.actions.refresh')}
          </button>
        </div>
      </div>
      {isLoading ? (
        <div className="cs-empty">{t('shared.statuses.loading')}</div>
      ) : error ? (
        <div className="cs-empty">
          <span className="cs-empty-title">
            {error instanceof Error
              ? error.message
              : t('home.components.ipInfo.errors.load')}
          </span>
          <button
            type="button"
            className="cs-ghost-btn"
            onClick={() => {
              void refresh()
            }}
          >
            {t('shared.actions.retry')}
          </button>
        </div>
      ) : (
        <div className="cs-kv-list">
          <div className="cs-ip-head">
            <span className="cs-ip-flag">
              {getCountryFlag(ipInfo?.country_code)}
            </span>
            <span className="cs-ip-country">
              {ipInfo?.country || t('home.components.ipInfo.labels.unknown')}
            </span>
          </div>
          <div className="cs-kv-row">
            <span className="cs-kv-key">
              {t('home.components.ipInfo.labels.ip')}
            </span>
            <span className="cs-kv-val">
              <span className="cs-kv-text">
                {showIp ? (ipInfo?.ip ?? '--') : '••••••••••'}
              </span>
              <button
                type="button"
                className="cs-icon-btn cs-icon-sm"
                aria-label={t('home.components.ipInfo.labels.ip')}
                aria-pressed={showIp}
                title={t('home.components.ipInfo.labels.ip')}
                onClick={toggleShowIp}
              >
                <CsIcon name={showIp ? 'eyeOff' : 'eye'} size={13} />
              </button>
            </span>
          </div>
          {infoRow(
            t('home.components.ipInfo.labels.asn'),
            ipInfo?.asn ? `AS${ipInfo.asn}` : 'N/A',
          )}
          {infoRow(
            t('home.components.ipInfo.labels.isp'),
            ipInfo?.organization,
          )}
          {infoRow(
            t('home.components.ipInfo.labels.org'),
            ipInfo?.asn_organization,
          )}
          {infoRow(
            t('home.components.ipInfo.labels.location'),
            [ipInfo?.city, ipInfo?.region].filter(Boolean).join(', '),
          )}
          {infoRow(
            t('home.components.ipInfo.labels.timezone'),
            ipInfo?.timezone,
          )}
          {infoRow(
            'Coords',
            ipInfo
              ? `${ipInfo.country_code || 'N/A'}, ${
                  ipInfo.longitude?.toFixed(2) ?? 'N/A'
                }, ${ipInfo.latitude?.toFixed(2) ?? 'N/A'}`
              : '--',
          )}
        </div>
      )}
    </section>
  )
})

const SystemInfoPanel = () => {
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

  const modeTone =
    modeLabelKey === 'home.components.systemInfo.badges.notRunning'
      ? ' cs-neutral'
      : ' cs-good'

  return (
    <section className="cs-panel">
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('home.components.systemInfo.title')}
        </span>
        <button
          type="button"
          className="cs-action-link"
          onClick={() => {
            void navigate(navigationItems.settings.path)
          }}
        >
          {t('home.components.systemInfo.actions.settings')} →
        </button>
      </div>
      <div className="cs-kv-list">
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {t('home.components.systemInfo.fields.osInfo')}
          </span>
          <span className="cs-kv-val">
            <span className="cs-kv-text">{osInfo || '--'}</span>
          </span>
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {t('home.components.systemInfo.fields.autoLaunch')}
          </span>
          <button
            type="button"
            className={`cs-status-badge${autoLaunchEnabled ? ' cs-good' : ' cs-neutral'}`}
            onClick={() => {
              void toggleAutoLaunch()
            }}
          >
            {t(
              autoLaunchEnabled
                ? 'shared.statuses.enabled'
                : 'shared.statuses.disabled',
            )}
          </button>
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {t('home.components.systemInfo.fields.runningMode')}
          </span>
          {isSidecarMode ? (
            <button
              type="button"
              className={`cs-status-badge${modeTone}`}
              onClick={() => {
                void installService()
              }}
            >
              {t(modeLabelKey)}
            </button>
          ) : (
            <span className={`cs-status-badge${modeTone}`}>
              {t(modeLabelKey)}
            </span>
          )}
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {t('home.components.systemInfo.fields.lastCheckUpdate')}
          </span>
          <button
            type="button"
            className="cs-kv-val cs-copyable"
            disabled={checkingUpdate}
            onClick={() => {
              void checkForUpdate(() => {
                void navigate(navigationItems.settings.path)
              })
            }}
          >
            <span className="cs-kv-text">
              {checkingUpdate
                ? t('shared.statuses.loading')
                : lastCheckUpdateText}
            </span>
          </button>
        </div>
        <div className="cs-kv-row">
          <span className="cs-kv-key">
            {t('home.components.systemInfo.fields.vergeVersion')}
          </span>
          <span className="cs-kv-val">
            <span className="cs-kv-text">v{appVersion}</span>
          </span>
        </div>
      </div>
    </section>
  )
}

const PanelRow = ({
  first,
  second,
}: {
  first: ReactNode
  second: ReactNode
}) => {
  if (!first && !second) return null
  if (!first) return <>{second}</>
  if (!second) return <>{first}</>
  return (
    <div className="cs-split-two">
      {first}
      {second}
    </div>
  )
}

const HomeTopbar = ({
  showMode,
  showNetwork,
  onOpenCardSettings,
}: {
  showMode: boolean
  showNetwork: boolean
  onOpenCardSettings: () => void
}) => {
  const { t } = useTranslation()
  const { runningMode, isServiceMode } = useSystemState()

  const statusLabel = isServiceMode
    ? t('skin.coolSlate.serviceModeActive')
    : runningMode === 'Sidecar'
      ? t('skin.coolSlate.sidecarActive')
      : t('skin.coolSlate.coreInactive')

  return (
    <SurgeTopbar title={t('skin.coolSlate.overview')} meta={statusLabel}>
      {showMode ? <ModeSegmented /> : null}
      {showMode && showNetwork ? <span className="cs-topbar-divider" /> : null}
      {showNetwork ? <TopbarToggles /> : null}
      <span className="cs-topbar-divider" />
      <button
        type="button"
        className="cs-icon-btn"
        aria-label={t('home.page.tooltips.manual')}
        title={t('home.page.tooltips.manual')}
        onClick={() => {
          void openExternalUrl(
            'https://clash-verge-rev.github.io/index.html',
          ).catch(showNotice.error)
        }}
      >
        <CsIcon name="help" />
      </button>
      <button
        type="button"
        className="cs-icon-btn"
        aria-label={t('home.page.tooltips.settings')}
        title={t('home.page.tooltips.settings')}
        onClick={onOpenCardSettings}
      >
        <CsIcon name="settings" />
      </button>
    </SurgeTopbar>
  )
}

export const Home = () => {
  const { homeCards, saveHomeCards } = useHomeCards()
  const { current } = useProfiles()
  const [cardSettingsOpen, setCardSettingsOpen] = useState(false)

  return (
    <>
      <HomeTopbar
        showMode={homeCards.mode}
        showNetwork={homeCards.network}
        onOpenCardSettings={() => setCardSettingsOpen(true)}
      />
      <div className="cs-workspace">
        {homeCards.traffic ? <TelemetryPanel /> : null}
        <PanelRow
          first={
            homeCards.proxy ? (
              <PolicyGroupsPanel key={current?.uid ?? 'none'} />
            ) : null
          }
          second={
            homeCards.profile || homeCards.clashinfo ? (
              <ExitSubscriptionPanel
                showProfile={homeCards.profile}
                showClashInfo={homeCards.clashinfo}
              />
            ) : null
          }
        />
        <PanelRow
          first={homeCards.test ? <TestsPanel /> : null}
          second={homeCards.ip ? <IpInfoPanel /> : null}
        />
        {homeCards.systeminfo ? <SystemInfoPanel /> : null}
        {homeCards.traffic ? <RecentConnectionsPanel /> : null}
      </div>
      <SkinHomeCardsModal
        Modal={CsModal}
        open={cardSettingsOpen}
        onClose={() => setCardSettingsOpen(false)}
        homeCards={homeCards}
        onSave={saveHomeCards}
      />
    </>
  )
}
