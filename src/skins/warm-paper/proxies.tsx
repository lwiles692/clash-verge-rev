import { useMemo, useState } from 'react'

import { ProviderButton } from '@/components/proxy/provider-button'
import { ProxyChainButton } from '@/components/proxy/proxy-chain-button'
import { ProxyGroups } from '@/components/proxy/proxy-groups'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useProfiles } from '@/hooks/use-profiles'
import { formatLatency, getLatencyTone } from '@/skins/shared/format'
import { groupTypeZh } from '@/skins/shared/labels'
import {
  isTestableMember,
  selectableGroup,
  type SkinProxyGroup,
} from '@/skins/shared/proxy-groups'
import {
  useSkinGroupDelays,
  useSkinProxies,
} from '@/skins/shared/use-skin-proxies'
import type { ResolvedProxyMember } from '@/types/proxy-view'

import { useWpIsZh, useWpText } from './i18n'
import {
  EmptyState,
  Icon,
  PageHeader,
  Segmented,
  type WpIconName,
} from './primitives'

const CHAIN_MODE_KEY = 'proxy-chain-mode-enabled'

type NodeSort = 'default' | 'latency' | 'name'

interface ChainTarget {
  uid: string
  editorMode: string
  mode: string
}

interface ProxyViewState {
  scope: string
  groupQuery: string
  group: string
  nodeQuery: string
  sort: NodeSort
  hideUnavailable: boolean
  chainTarget?: ChainTarget
}

const DEFAULT_VIEW: Omit<ProxyViewState, 'scope'> = {
  groupQuery: '',
  group: '',
  nodeQuery: '',
  sort: 'default',
  hideUnavailable: false,
}

const GROUP_ICONS: Record<string, WpIconName> = {
  Selector: 'route',
  URLTest: 'bolt',
  Fallback: 'branch',
  LoadBalance: 'activity',
  Relay: 'layers',
}

const GROUP_TAG_CLASS: Record<string, string> = {
  Selector: 'tag tag-purple',
  URLTest: 'tag tag-green',
  Fallback: 'tag tag-amber',
  LoadBalance: 'tag tag-cyan',
}

const latencyClass = (delay: number) => {
  switch (getLatencyTone(delay)) {
    case 'good':
      return 'node-lat text-green'
    case 'fair':
      return 'node-lat text-amber'
    case 'poor':
    case 'bad':
      return 'node-lat text-red'
    default:
      return 'node-lat text-muted'
  }
}

interface NodeRow {
  member: ResolvedProxyMember
  index: number
  name: string
  type: string
  delay: number
  selectable: boolean
  testable: boolean
}

const buildRows = (
  entry: SkinProxyGroup,
  delays: ((member: ResolvedProxyMember) => number) | undefined,
): NodeRow[] => {
  const groupSelectable = selectableGroup(entry.group.type)
  return entry.members.map(({ index, member }) => {
    const resolved = member.kind !== 'unresolved'
    return {
      index,
      member,
      name: member.ref.name,
      type: member.kind === 'node' ? member.node.type : member.kind,
      delay: delays && resolved ? delays(member) : -1,
      selectable: resolved && groupSelectable,
      testable: isTestableMember(member),
    }
  })
}

export const Proxies = () => {
  const text = useWpText()
  const zh = useWpIsZh()
  const { current: currentProfile } = useProfiles()
  const {
    groups,
    currentMode,
    isPending,
    onChangeMode,
    selectNode,
    testNodeDelay,
    testGroupDelay,
    isNodeTesting,
    isGroupTesting,
  } = useSkinProxies()
  const delaysByGroup = useSkinGroupDelays(groups)

  const [testingAll, setTestingAll] = useState(false)
  const [isChainMode, setIsChainMode] = useLocalStorage(CHAIN_MODE_KEY, false)
  const [chainGroup, setChainGroup] = useLocalStorage(
    `proxy-chain-group:${currentProfile?.uid ?? ''}`,
    '',
  )
  const scopeKey = `${currentProfile?.uid ?? ''}:${currentMode ?? ''}`
  const [rawView, setRawView] = useState<ProxyViewState>({
    scope: '',
    ...DEFAULT_VIEW,
  })
  const view =
    rawView.scope === scopeKey ? rawView : { ...DEFAULT_VIEW, scope: scopeKey }
  const updateView = (patch: Partial<ProxyViewState>) =>
    setRawView({ ...view, ...patch })
  const { groupQuery, nodeQuery, sort, hideUnavailable, chainTarget } = view
  const selectedGroupName = view.group

  const visibleGroups = useMemo(() => {
    const keyword = groupQuery.trim().toLowerCase()
    if (!keyword) return groups
    return groups.filter((entry) =>
      entry.group.name.toLowerCase().includes(keyword),
    )
  }, [groupQuery, groups])

  const activeGroup =
    visibleGroups.find((entry) => entry.group.name === selectedGroupName) ??
    visibleGroups[0]

  const activeGroupName = activeGroup?.group.name ?? ''
  const groupTesting = activeGroupName ? isGroupTesting(activeGroupName) : false

  const rows = useMemo(() => {
    if (!activeGroup) return []
    const delays = delaysByGroup.get(activeGroup.group.name)
    const keyword = nodeQuery.trim().toLowerCase()
    const list = buildRows(activeGroup, delays?.of)
      .filter((row) => !keyword || row.name.toLowerCase().includes(keyword))
      .filter((row) => {
        if (!hideUnavailable) return true
        const tone = getLatencyTone(row.delay)
        return tone !== 'untested' && tone !== 'bad'
      })
    if (sort === 'name') {
      return list.sort((left, right) => left.name.localeCompare(right.name))
    }
    if (sort === 'latency') {
      const measured = (tone: string) =>
        tone === 'good' || tone === 'fair' || tone === 'poor'
      return list.sort((left, right) => {
        const isLeft = measured(getLatencyTone(left.delay))
        const isRight = measured(getLatencyTone(right.delay))
        if (isLeft !== isRight) return isLeft ? -1 : 1
        return left.delay - right.delay
      })
    }
    return list
  }, [activeGroup, delaysByGroup, hideUnavailable, nodeQuery, sort])

  const modeLabel =
    currentMode === 'global'
      ? text.modeGlobal
      : currentMode === 'direct'
        ? text.modeDirect
        : text.modeRule

  const groupSubtitle = (entry: SkinProxyGroup) => {
    const now = entry.group.now
    if (!now) return '--'
    const member = entry.members.find(
      (item) => item.member.ref.name === now,
    )?.member
    const delay =
      member && member.kind !== 'unresolved'
        ? (delaysByGroup.get(entry.group.name)?.of(member) ?? -1)
        : -1
    return `${now} · ${formatLatency(delay, undefined, zh)}`
  }

  const groupDescription = (type: string) => {
    if (type === 'Selector') return text.groupDescSelector
    if (type === 'URLTest') return text.groupDescUrlTest
    if (type === 'Fallback') return text.groupDescFallback
    if (type === 'LoadBalance') return text.groupDescLoadBalance
    return text.groupDescDefault
  }

  const applyChainMode = (enabled: boolean) => {
    if (!enabled) updateView({ chainTarget: undefined })
    setIsChainMode(enabled && currentMode !== 'direct')
  }

  const openChainGroup = (group: string) => {
    if (!currentProfile?.uid || !currentMode || currentMode === 'direct') return
    if (group !== 'GLOBAL') setChainGroup(group)
    updateView({
      chainTarget: {
        uid: currentProfile.uid,
        editorMode: group === 'GLOBAL' ? 'global' : 'rule',
        mode: currentMode,
      },
    })
    if (!isChainMode) applyChainMode(true)
  }

  const editorMode =
    chainTarget &&
    chainTarget.uid === currentProfile?.uid &&
    chainTarget.mode === currentMode
      ? chainTarget.editorMode
      : undefined

  const handleTestAll = async () => {
    setTestingAll(true)
    try {
      await Promise.all(
        visibleGroups.map((entry) => testGroupDelay(entry.group.name)),
      )
    } finally {
      setTestingAll(false)
    }
  }

  const handleSelectNode = (groupName: string, proxyName: string) => {
    selectNode(groupName, proxyName)
  }

  const headerActions = (
    <>
      <Segmented
        label={text.proxiesTitle}
        value={currentMode ?? 'rule'}
        onChange={(mode) => {
          if (isPending) return
          void onChangeMode(mode).catch(console.error)
        }}
        options={[
          { value: 'rule' as const, label: text.modeRuleShort },
          { value: 'global' as const, label: text.modeGlobalShort },
          { value: 'direct' as const, label: text.modeDirectShort },
        ]}
      />
      <ProviderButton />
      {currentMode === 'direct' ? null : (
        <ProxyChainButton
          key={currentProfile?.uid ?? 'none'}
          profile={currentProfile}
          editing={isChainMode}
          onToggle={applyChainMode}
          onOpenGroup={openChainGroup}
        />
      )}
      <button
        type="button"
        className={`btn btn-primary${testingAll ? ' is-loading' : ''}`}
        style={{ minInlineSize: 108 }}
        disabled={testingAll || visibleGroups.length === 0}
        aria-busy={testingAll}
        onClick={() => void handleTestAll()}
      >
        <Icon name="bolt" />
        {testingAll ? text.testing : text.testAllLatency}
      </button>
    </>
  )

  const chainEditor =
    isChainMode && currentMode && currentMode !== 'direct' ? (
      <ProxyGroups
        mode={editorMode ?? currentMode}
        chainGroup={chainGroup}
        onGroupSelect={setChainGroup}
        isChainMode={isChainMode}
        onExitChainMode={() => applyChainMode(false)}
      />
    ) : null

  const directMode = currentMode === 'direct'

  return (
    <div className="content page-content-fill">
      <PageHeader
        title={text.proxiesTitle}
        subtitle={
          <>
            <span>{modeLabel}</span>
            <span className="sub-sep" aria-hidden="true" />
            <span>
              {text.proxiesCurrentNode}
              <strong>{activeGroup?.group.now || '--'}</strong>
            </span>
          </>
        }
        actions={headerActions}
      />

      {directMode ? (
        <div className="table-card">
          <EmptyState
            icon="route"
            title={text.directModeTitle}
            desc={text.directModeDesc}
            action={
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onChangeMode('rule').catch(console.error)}
              >
                {text.directModeAction}
              </button>
            }
          />
        </div>
      ) : isChainMode && chainEditor ? (
        <div className="table-card">
          <div className="chain-slot">{chainEditor}</div>
        </div>
      ) : (
        <div className="md-shell">
          <aside className="group-pane" aria-label={text.navProxies}>
            <div className="group-search">
              <div className="input-icon-wrap">
                <Icon name="search" />
                <input
                  type="search"
                  className="text-input text-input-sm"
                  value={groupQuery}
                  placeholder={text.groupSearchPlaceholder}
                  aria-label={text.groupSearchPlaceholder}
                  onChange={(event) =>
                    updateView({ groupQuery: event.target.value })
                  }
                />
              </div>
            </div>
            <ul className="group-list">
              {visibleGroups.map((entry) => {
                const type = entry.group.type
                const isActive = entry.group.name === activeGroupName
                return (
                  <li key={entry.group.name}>
                    <button
                      type="button"
                      className="group-btn"
                      aria-pressed={isActive}
                      onClick={() => updateView({ group: entry.group.name })}
                    >
                      <span className="group-icon">
                        <Icon name={GROUP_ICONS[type] ?? 'route'} />
                      </span>
                      <span className="group-btn-copy">
                        <span className="group-btn-name">
                          {entry.group.name}
                        </span>
                        <span className="group-btn-sub">
                          {groupSubtitle(entry)}
                        </span>
                      </span>
                      <Icon name="chevron-right" />
                    </button>
                  </li>
                )
              })}
              {visibleGroups.length === 0 ? (
                <li
                  style={{
                    padding: '12px 16px',
                    fontSize: 12,
                    color: 'var(--text-label)',
                  }}
                >
                  {text.noGroupMatch}{' '}
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => updateView({ groupQuery: '' })}
                  >
                    {text.clear}
                  </button>
                </li>
              ) : null}
            </ul>
            <div className="group-pane-foot">
              {text.currentProfileFoot} · {currentProfile?.name ?? '--'}
            </div>
          </aside>

          <section className="detail-pane" aria-label={text.proxiesTitle}>
            {activeGroup ? (
              <>
                <div className="detail-head">
                  <div className="detail-title-row">
                    <h2 className="detail-title">
                      <span>{activeGroup.group.name}</span>
                      <span
                        className={
                          GROUP_TAG_CLASS[activeGroup.group.type] ??
                          'tag tag-neutral'
                        }
                      >
                        {zh
                          ? groupTypeZh(activeGroup.group.type)
                          : activeGroup.group.type}
                      </span>
                    </h2>
                    <div className="detail-actions">
                      <select
                        className="select-input select-input-sm"
                        style={{ inlineSize: 126 }}
                        aria-label={text.sortDefault}
                        value={sort}
                        onChange={(event) =>
                          updateView({ sort: event.target.value as NodeSort })
                        }
                      >
                        <option value="default">{text.sortDefault}</option>
                        <option value="latency">{text.sortLatency}</option>
                        <option value="name">{text.sortName}</option>
                      </select>
                      <button
                        type="button"
                        className={`btn btn-secondary btn-sm${groupTesting ? ' is-loading' : ''}`}
                        style={{ minInlineSize: 86 }}
                        disabled={groupTesting}
                        onClick={() =>
                          void testGroupDelay(activeGroup.group.name)
                        }
                      >
                        <Icon name="bolt" />
                        {groupTesting ? text.testing : text.testGroup}
                      </button>
                    </div>
                  </div>
                  <div className="detail-sub-row">
                    <p className="detail-desc">
                      {groupDescription(activeGroup.group.type)}
                    </p>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        flex: 'none',
                      }}
                    >
                      <label
                        className="check-inline"
                        style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                      >
                        <input
                          type="checkbox"
                          className="switch-input"
                          checked={hideUnavailable}
                          onChange={(event) =>
                            updateView({
                              hideUnavailable: event.target.checked,
                            })
                          }
                        />
                        {text.hideUnavailable}
                      </label>
                      <div className="input-icon-wrap">
                        <Icon name="search" />
                        <input
                          type="search"
                          className="text-input text-input-sm"
                          style={{ inlineSize: 176 }}
                          value={nodeQuery}
                          placeholder={text.nodeFilterPlaceholder}
                          aria-label={text.nodeFilterPlaceholder}
                          onChange={(event) =>
                            updateView({ nodeQuery: event.target.value })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="node-scroll">
                  {rows.length > 0 ? (
                    <div className="node-grid">
                      {rows.map((row) => {
                        const isSelected = activeGroup.group.now === row.name
                        const testing = isNodeTesting(
                          activeGroup.group.name,
                          row.member,
                        )
                        const delay = testing ? -2 : row.delay
                        return (
                          <div
                            key={`${row.name}-${row.index}`}
                            className={`node-card${isSelected ? ' is-selected' : ''}`}
                          >
                            <button
                              type="button"
                              className="node-select"
                              aria-pressed={isSelected}
                              aria-label={row.name}
                              disabled={!row.selectable}
                              onClick={() =>
                                handleSelectNode(
                                  activeGroup.group.name,
                                  row.name,
                                )
                              }
                            />
                            <span className="node-card-top">
                              <span className="node-name">{row.name}</span>
                              <Icon name="check" className="node-check" />
                            </span>
                            <span className="node-card-bottom">
                              <span className="node-type">
                                {zh && row.type === 'group'
                                  ? '策略组'
                                  : zh && row.type === 'unresolved'
                                    ? '未解析'
                                    : row.type}
                              </span>
                              {row.testable ? (
                                <button
                                  type="button"
                                  className={latencyClass(delay)}
                                  disabled={testing}
                                  title={text.testGroup}
                                  onClick={() =>
                                    void testNodeDelay(
                                      activeGroup.group.name,
                                      row.member,
                                    )
                                  }
                                >
                                  {formatLatency(delay, undefined, zh)}
                                </button>
                              ) : (
                                <span className={latencyClass(delay)}>
                                  {formatLatency(delay, undefined, zh)}
                                </span>
                              )}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <EmptyState
                      icon="search"
                      title={text.noNodeMatch}
                      desc={text.noNodeMatchDesc}
                      action={
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            updateView({
                              nodeQuery: '',
                              hideUnavailable: false,
                            })
                          }}
                        >
                          {text.clearNodeFilter}
                        </button>
                      }
                    />
                  )}
                </div>
                <div className="detail-foot">
                  <span>
                    {text.nodeCountLabel} {rows.length} /{' '}
                    {activeGroup.members.length} {text.nodeCountUnit}
                  </span>
                  <span>{activeGroup.group.now ?? '--'}</span>
                </div>
              </>
            ) : (
              <EmptyState
                icon="route"
                title={text.noGroupMatch}
                desc={text.directModeDesc}
                action={
                  groupQuery ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => updateView({ groupQuery: '' })}
                    >
                      {text.clear}
                    </button>
                  ) : undefined
                }
              />
            )}
          </section>
        </div>
      )}
    </div>
  )
}
