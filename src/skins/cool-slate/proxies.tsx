import { useMemo, useState } from 'react'

import { ProviderButton } from '@/components/proxy/provider-button'
import { ProxyChainButton } from '@/components/proxy/proxy-chain-button'
import { ProxyGroups } from '@/components/proxy/proxy-groups'
import { useGroupDelays } from '@/hooks/use-group-delays'
import { useProfiles } from '@/hooks/use-profiles'
import { PRESET_PROXY_NAMES } from '@/hooks/use-proxy-delay-state'
import { useVerge } from '@/hooks/use-verge'
import { extractRegionCode } from '@/skins/shared/format'
import type { SkinProxyGroup } from '@/skins/shared/proxy-groups'
import { useSkinProxies } from '@/skins/shared/use-skin-proxies'
import {
  isIdleChain,
  isInteractableMember,
  type ResolvedProxyMember,
} from '@/types/proxy-view'
import { compareByDelay, DEFAULT_DELAY_TIMEOUT } from '@/utils/delay'

import { CsIcon } from './icons'
import { useSurgeText } from './text'
import {
  LatencyPill,
  ModeSegmented,
  SearchInput,
  SurgeTopbar,
  TopbarToggles,
} from './ui'

type SortKey = 'default' | 'delay' | 'name'

const SELECTABLE_GROUP_TYPES = ['Selector', 'URLTest', 'Fallback']

const memberType = (member: ResolvedProxyMember): string => {
  if (member.kind === 'node') return member.node.type
  if (member.kind === 'group') return member.group.type
  return 'Unresolved'
}

const memberHistoryDelay = (member: ResolvedProxyMember): number => {
  const history = member.kind === 'node' ? member.node.history : undefined
  if (!history || history.length === 0) return -1
  return history[history.length - 1].delay
}

const canSelectMember = (
  groupType: string,
  member: ResolvedProxyMember,
): boolean =>
  SELECTABLE_GROUP_TYPES.includes(groupType) &&
  isInteractableMember(member) &&
  !isIdleChain(member)

const canTestMember = (member: ResolvedProxyMember): boolean =>
  member.kind === 'node' &&
  !isIdleChain(member) &&
  !PRESET_PROXY_NAMES.includes(member.ref.name)

const canBatchTestMember = (member: ResolvedProxyMember): boolean =>
  isInteractableMember(member) &&
  !isIdleChain(member) &&
  !PRESET_PROXY_NAMES.includes(member.ref.name)

const NodeCard = ({
  groupName,
  groupType,
  member,
  selected,
  testing,
  timeout,
  onSelect,
  onTest,
}: {
  groupName: string
  groupType: string
  member: ResolvedProxyMember
  selected: boolean
  testing: boolean
  timeout: number
  onSelect: () => void
  onTest: () => void
}) => {
  const text = useSurgeText()
  const delayValue = useGroupDelays(groupName, member, false)
  const delay =
    typeof delayValue === 'number' ? delayValue : memberHistoryDelay(member)
  const name = member.ref.name
  const region = extractRegionCode(name)
  const udp = member.kind === 'node' ? member.node.udp : false
  const selectable = canSelectMember(groupType, member)
  const testable = canTestMember(member)

  return (
    <div className="cs-node-card-wrap">
      <button
        type="button"
        className={`cs-node-card${selected ? ' cs-selected' : ''}`}
        disabled={!selectable}
        onClick={onSelect}
      >
        <div className="cs-node-card-top">
          <div className="cs-node-title-wrap">
            {region ? <span className="cs-region-code">{region}</span> : null}
            <span className="cs-node-name" title={name}>
              {name}
            </span>
          </div>
        </div>
        <div className="cs-node-card-bottom">
          <span>{memberType(member)}</span>
          {selected ? (
            <span className="cs-check-badge">
              ✓ {text('当前使用', 'In use')}
            </span>
          ) : udp ? (
            <span className="cs-udp-badge">UDP</span>
          ) : null}
        </div>
      </button>
      <LatencyPill
        delayMs={delay}
        testing={testing}
        timeout={timeout}
        onTest={testable ? onTest : undefined}
      />
    </div>
  )
}

const GroupSummaryRow = ({
  entry,
  timeout,
  onOpen,
}: {
  entry: SkinProxyGroup
  timeout: number
  onOpen: () => void
}) => {
  const text = useSurgeText()
  const { group, members } = entry
  const current = useMemo(
    () =>
      group.now
        ? members.find(({ member }) => member.ref.name === group.now)?.member
        : undefined,
    [group.now, members],
  )
  const delayValue = useGroupDelays(group.name, current, false)
  const delay = typeof delayValue === 'number' ? delayValue : -1
  const region = extractRegionCode(group.now ?? '')
  return (
    <button type="button" className="cs-secondary-group-row" onClick={onOpen}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontWeight: 600 }}>{group.name}</span>
        <span className="cs-rule-text">
          {group.type} ·{' '}
          {text(`${members.length} 个节点`, `${members.length} nodes`)}
        </span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="cs-route-pill">
          {region ? <span className="cs-region-code">{region}</span> : null}
          {group.now ?? '--'}
        </span>
        <LatencyPill delayMs={delay} timeout={timeout} />
      </span>
    </button>
  )
}

const readChainMode = () => {
  try {
    return localStorage.getItem('proxy-chain-mode-enabled') === 'true'
  } catch {
    return false
  }
}

const ProxiesView = () => {
  const text = useSurgeText()
  const {
    groups,
    currentMode,
    selectNode,
    testNodeDelay,
    testGroupDelay,
    delaysByGroup,
    isNodeTesting,
    isGroupTesting,
  } = useSkinProxies()
  const { current } = useProfiles()
  const { verge } = useVerge()
  const timeout = verge?.default_latency_timeout || DEFAULT_DELAY_TIMEOUT
  const [selectedGroup, setSelectedGroup] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('default')
  const [chainMode, setChainMode] = useState(readChainMode)
  const [chainTarget, setChainTarget] = useState<{
    uid: string
    editorMode: string
    mode: string
  }>()
  const [othersOpen, setOthersOpen] = useState(true)

  const activeEntry = useMemo(
    () =>
      groups.find((entry) => entry.group.name === selectedGroup) ?? groups[0],
    [groups, selectedGroup],
  )
  const activeGroupName = activeEntry?.group.name ?? ''
  const activeGroupType = activeEntry?.group.type ?? ''
  const delaySnapshot = delaysByGroup.get(activeGroupName)

  const editorMode =
    chainTarget &&
    chainTarget.uid === current?.uid &&
    chainTarget.mode === currentMode
      ? chainTarget.editorMode
      : undefined

  const nodeCount = useMemo(
    () =>
      groups.reduce(
        (total, entry) =>
          total +
          entry.members.filter(({ member }) => member.kind !== 'unresolved')
            .length,
        0,
      ),
    [groups],
  )

  const testableCount = useMemo(
    () =>
      (activeEntry?.members ?? []).filter(({ member }) =>
        canBatchTestMember(member),
      ).length,
    [activeEntry],
  )

  const visibleMembers = useMemo(() => {
    if (!activeEntry) return []
    const normalized = query.trim().toLowerCase()
    const filtered = activeEntry.members.filter(({ member }) => {
      if (!normalized) return true
      const haystack = `${member.ref.name} ${memberType(member)}`.toLowerCase()
      return haystack.includes(normalized)
    })
    if (sort === 'name') {
      return [...filtered].sort((left, right) =>
        left.member.ref.name.localeCompare(right.member.ref.name),
      )
    }
    if (sort === 'delay') {
      const snapshot = delaySnapshot
      const delayOf = (member: ResolvedProxyMember) =>
        snapshot ? snapshot.of(member) : memberHistoryDelay(member)
      return [...filtered].sort((left, right) =>
        compareByDelay(delayOf(left.member), delayOf(right.member), timeout),
      )
    }
    return filtered
  }, [activeEntry, delaySnapshot, query, sort, timeout])

  const otherGroups = useMemo(
    () =>
      groups.filter((entry) => entry.group.name !== activeEntry?.group.name),
    [activeEntry?.group.name, groups],
  )

  const applyChainMode = (enabled: boolean) => {
    setChainMode(enabled)
    if (!enabled) setChainTarget(undefined)
    try {
      localStorage.setItem('proxy-chain-mode-enabled', String(enabled))
    } catch {
      // Storage is optional; the session keeps the toggle state.
    }
  }

  const selectGroupTab = (name: string) => {
    setSelectedGroup(name)
    setChainTarget(undefined)
  }

  const startGroupTest = () => {
    if (!activeGroupName) return
    void testGroupDelay(activeGroupName)
  }

  const startNodeTest = (groupName: string, index: number) => {
    void testNodeDelay(groupName, index)
  }

  const groupTesting = isGroupTesting(activeGroupName)

  const openChainGroup = (group: string) => {
    if (!current?.uid || !currentMode) return
    if (group !== 'GLOBAL') setSelectedGroup(group)
    setChainTarget({
      uid: current.uid,
      editorMode: group === 'GLOBAL' ? 'global' : 'rule',
      mode: currentMode,
    })
    if (!chainMode) applyChainMode(true)
  }

  const selectedName = activeEntry?.group.now ?? ''

  return (
    <>
      <SurgeTopbar
        title={text('代理策略', 'Proxies')}
        meta={text(
          `${groups.length} 个策略组 · ${nodeCount} 个可用节点`,
          `${groups.length} groups · ${nodeCount} nodes`,
        )}
      >
        <ModeSegmented />
        <span className="cs-topbar-divider" />
        <TopbarToggles />
      </SurgeTopbar>

      <div className="cs-workspace">
        <div className="cs-toolbar-inline">
          <div className="cs-toolbar-group">
            {groups.map((entry) => (
              <button
                key={entry.group.name}
                type="button"
                className={`cs-pill-tab${entry.group.name === activeGroupName ? ' cs-active' : ''}`}
                onClick={() => selectGroupTab(entry.group.name)}
              >
                {entry.group.name}
                <span className="cs-cnt">{entry.members.length}</span>
              </button>
            ))}
          </div>
          <div className="cs-toolbar-group">
            <ProviderButton />
            <button
              type="button"
              className={`cs-ghost-btn${chainMode ? ' cs-active' : ''}`}
              onClick={() => applyChainMode(!chainMode)}
            >
              <CsIcon name="link" size={13} />
              {text('链式代理', 'Chain mode')}
            </button>
            <button
              type="button"
              className="cs-primary-btn"
              disabled={!activeGroupName || testableCount === 0 || groupTesting}
              onClick={startGroupTest}
            >
              <CsIcon name="bolt" size={13} strokeWidth={2} />
              {groupTesting
                ? text('测速中...', 'Testing...')
                : text('延迟测速', 'Latency test')}
            </button>
          </div>
        </div>

        {chainMode ? (
          <>
            <div className="cs-chain-banner">
              <div className="cs-chain-flow">
                <span className="cs-status-badge cs-accent">
                  {text('链式代理模式', 'Chain proxy mode')}
                </span>
                <ProxyChainButton
                  key={current?.uid}
                  profile={current}
                  editing={chainMode}
                  onToggle={applyChainMode}
                  onOpenGroup={openChainGroup}
                />
              </div>
              <button
                type="button"
                className="cs-ghost-btn"
                onClick={() => applyChainMode(false)}
              >
                {text('退出链式模式', 'Exit chain mode')}
              </button>
            </div>
            <div className="cs-panel" style={{ height: 560 }}>
              <ProxyGroups
                mode={editorMode ?? currentMode ?? 'rule'}
                chainGroup={selectedGroup}
                onGroupSelect={setSelectedGroup}
                isChainMode={chainMode}
                onExitChainMode={() => applyChainMode(false)}
              />
            </div>
          </>
        ) : activeEntry ? (
          <>
            <div className="cs-panel">
              <div className="cs-panel-header cs-bordered">
                <div className="cs-panel-title">
                  <span>{activeEntry.group.name}</span>
                  <span
                    className="cs-status-badge cs-neutral cs-mono"
                    style={{ fontSize: 10.5 }}
                  >
                    {activeEntry.group.type.toUpperCase()}
                  </span>
                  <span
                    style={{
                      fontWeight: 450,
                      fontSize: 12,
                      color: 'var(--text-tertiary)',
                      marginLeft: 4,
                    }}
                  >
                    {text('当前：', 'Current: ')}
                    <strong
                      style={{ color: 'var(--text-primary)', fontWeight: 600 }}
                    >
                      {selectedName ? (
                        <>
                          {extractRegionCode(selectedName) ? (
                            <>{extractRegionCode(selectedName)} · </>
                          ) : null}
                          {selectedName}
                        </>
                      ) : (
                        '--'
                      )}
                    </strong>
                  </span>
                </div>
                <div className="cs-toolbar-group">
                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder={text(
                      '搜索节点、地区或协议...',
                      'Search nodes, regions or protocols...',
                    )}
                  />
                  <div className="cs-segmented">
                    <button
                      type="button"
                      className={`cs-seg-btn${sort === 'default' ? ' cs-active' : ''}`}
                      onClick={() => setSort('default')}
                    >
                      {text('默认', 'Default')}
                    </button>
                    <button
                      type="button"
                      className={`cs-seg-btn${sort === 'delay' ? ' cs-active' : ''}`}
                      onClick={() => setSort('delay')}
                    >
                      {text('按延迟', 'Latency')}
                    </button>
                    <button
                      type="button"
                      className={`cs-seg-btn${sort === 'name' ? ' cs-active' : ''}`}
                      onClick={() => setSort('name')}
                    >
                      {text('按名称', 'Name')}
                    </button>
                  </div>
                </div>
              </div>

              {visibleMembers.length > 0 ? (
                <div className="cs-node-grid">
                  {visibleMembers.map(({ index, member }) => (
                    <NodeCard
                      key={`${member.ref.name}-${index}`}
                      groupName={activeGroupName}
                      groupType={activeGroupType}
                      member={member}
                      selected={member.ref.name === selectedName}
                      testing={isNodeTesting(activeGroupName, index)}
                      timeout={timeout}
                      onSelect={() =>
                        selectNode(activeGroupName, member.ref.name)
                      }
                      onTest={() => startNodeTest(activeGroupName, index)}
                    />
                  ))}
                </div>
              ) : (
                <div className="cs-empty">
                  <span className="cs-empty-title">
                    {text(
                      '没有匹配的节点',
                      'No nodes match the current search',
                    )}
                  </span>
                </div>
              )}
            </div>

            {otherGroups.length > 0 ? (
              <div className="cs-panel">
                <button
                  type="button"
                  className="cs-panel-header cs-bordered cs-collapse-header"
                  onClick={() => setOthersOpen((open) => !open)}
                >
                  <span className="cs-panel-title">
                    {text('其它分流策略组', 'Other policy groups')}
                  </span>
                  <span className="cs-panel-meta">
                    {othersOpen
                      ? text('点击收起', 'Collapse')
                      : text(
                          `点击展开 ${otherGroups.length} 个策略组`,
                          `Expand ${otherGroups.length} groups`,
                        )}
                  </span>
                </button>
                {othersOpen ? (
                  <div>
                    {otherGroups.map((entry) => (
                      <GroupSummaryRow
                        key={entry.group.name}
                        entry={entry}
                        timeout={timeout}
                        onOpen={() => selectGroupTab(entry.group.name)}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : (
          <div className="cs-panel">
            <div className="cs-empty">
              <span className="cs-empty-title">
                {currentMode === 'direct'
                  ? text(
                      '当前为直连模式，策略组暂不生效',
                      'Direct mode bypasses policy groups',
                    )
                  : text('暂未获取到策略组', 'No policy groups loaded yet')}
              </span>
              <span>
                {text(
                  '切换到规则或全局模式后即可管理节点',
                  'Switch to rule or global mode to manage nodes',
                )}
              </span>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

export const Proxies = () => {
  const { current } = useProfiles()
  return <ProxiesView key={current?.uid ?? 'none'} />
}
