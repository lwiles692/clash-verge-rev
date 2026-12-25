import {
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { ProviderButton } from '@/components/proxy/provider-button'
import { ProxyChainButton } from '@/components/proxy/proxy-chain-button'
import { ProxyGroups } from '@/components/proxy/proxy-groups'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useProfiles } from '@/hooks/use-profiles'
import { formatLatency, getLatencyTone } from '@/skins/shared/format'
import { groupTypeLabel } from '@/skins/shared/labels'
import {
  isTestableMember,
  selectableGroup,
  type SkinProxyGroup,
} from '@/skins/shared/proxy-groups'
import {
  useSkinGroupDelays,
  useSkinProxies,
} from '@/skins/shared/use-skin-proxies'
import { VirtualGrid } from '@/skins/shared/virtual-grid'
import type { ResolvedProxyMember } from '@/types/proxy-view'

import { useWpText } from './i18n'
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

interface BaseNodeRow {
  member: ResolvedProxyMember
  index: number
  name: string
  nameLower: string
  type: string
  selectable: boolean
  testable: boolean
}

interface NodeRow extends BaseNodeRow {
  delay: number
}

const buildBaseRows = (entry: SkinProxyGroup): BaseNodeRow[] => {
  const groupSelectable = selectableGroup(entry.group.type)
  return entry.members.map(({ index, member }) => {
    const resolved = member.kind !== 'unresolved'
    return {
      index,
      member,
      name: member.ref.name,
      nameLower: member.ref.name.toLowerCase(),
      type: member.kind === 'node' ? member.node.type : member.kind,
      selectable: resolved && groupSelectable,
      testable: isTestableMember(member),
    }
  })
}

const GroupListItem = memo(
  ({
    name,
    type,
    subtitle,
    isActive,
    onSelect,
  }: {
    name: string
    type: string
    subtitle: string
    isActive: boolean
    onSelect: (groupName: string) => void
  }) => (
    <li>
      <button
        type="button"
        className="group-btn"
        aria-pressed={isActive}
        onClick={() => onSelect(name)}
      >
        <span className="group-icon">
          <Icon name={GROUP_ICONS[type] ?? 'route'} />
        </span>
        <span className="group-btn-copy">
          <span className="group-btn-name">{name}</span>
          <span className="group-btn-sub">{subtitle}</span>
        </span>
        <Icon name="chevron-right" />
      </button>
    </li>
  ),
)

const NodeCard = memo(
  ({
    groupName,
    row,
    isSelected,
    testing,
    testTitle,
    onSelect,
    onTest,
  }: {
    groupName: string
    row: NodeRow
    isSelected: boolean
    testing: boolean
    testTitle: string
    onSelect: (groupName: string, proxyName: string) => void
    onTest: (groupName: string, member: ResolvedProxyMember) => void
  }) => {
    const { t } = useTranslation()
    const latencyLabels = {
      timeout: t('shared.labels.timeout'),
      error: t('shared.feedback.errors.label'),
    }
    const delay = testing ? -2 : row.delay
    return (
      <div className={`node-card${isSelected ? ' is-selected' : ''}`}>
        <button
          type="button"
          className="node-select"
          aria-pressed={isSelected}
          aria-label={row.name}
          disabled={!row.selectable}
          onClick={() => onSelect(groupName, row.name)}
        />
        <span className="node-card-top">
          <span className="node-name">{row.name}</span>
          <Icon name="check" className="node-check" />
        </span>
        <span className="node-card-bottom">
          <span className="node-type">
            {row.type === 'group'
              ? t('skin.helpers.groupTypes.fallbackType')
              : row.type === 'unresolved'
                ? t('skin.common.unresolved')
                : row.type}
          </span>
          {row.testable ? (
            <button
              type="button"
              className={latencyClass(delay)}
              disabled={testing}
              title={testTitle}
              onClick={() => onTest(groupName, row.member)}
            >
              {formatLatency(delay, undefined, latencyLabels)}
            </button>
          ) : (
            <span className={latencyClass(delay)}>
              {formatLatency(delay, undefined, latencyLabels)}
            </span>
          )}
        </span>
      </div>
    )
  },
)

const ProxiesView = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const latencyLabels = {
    timeout: t('shared.labels.timeout'),
    error: t('shared.feedback.errors.label'),
  }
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
  const nodeScrollRef = useRef<HTMLDivElement>(null)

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
  const updateView = useCallback(
    (patch: Partial<ProxyViewState>) =>
      setRawView((prev) => {
        const base =
          prev.scope === scopeKey ? prev : { ...DEFAULT_VIEW, scope: scopeKey }
        return { ...base, ...patch }
      }),
    [scopeKey],
  )
  const { groupQuery, nodeQuery, sort, hideUnavailable, chainTarget } = view
  const deferredGroupQuery = useDeferredValue(groupQuery)
  const deferredNodeQuery = useDeferredValue(nodeQuery)
  const selectedGroupName = view.group

  const indexedGroups = useMemo(
    () =>
      groups.map((entry) => {
        const now = entry.group.now
        const nowMember = now
          ? entry.members.find((item) => item.member.ref.name === now)?.member
          : undefined
        return {
          entry,
          nameLower: entry.group.name.toLowerCase(),
          nowMember,
        }
      }),
    [groups],
  )

  const visibleGroups = useMemo(() => {
    const keyword = deferredGroupQuery.trim().toLowerCase()
    if (!keyword) return indexedGroups
    return indexedGroups.filter((item) => item.nameLower.includes(keyword))
  }, [deferredGroupQuery, indexedGroups])

  const activeEntry =
    visibleGroups.find((item) => item.entry.group.name === selectedGroupName) ??
    visibleGroups[0]
  const activeGroup = activeEntry?.entry

  const activeGroupName = activeGroup?.group.name ?? ''
  const groupTesting = activeGroupName ? isGroupTesting(activeGroupName) : false

  const baseRows = useMemo(
    () => (activeGroup ? buildBaseRows(activeGroup) : []),
    [activeGroup],
  )

  const activeGroupDelays = activeGroupName
    ? delaysByGroup.get(activeGroupName)
    : undefined

  const rows = useMemo(() => {
    if (baseRows.length === 0) return []
    const keyword = deferredNodeQuery.trim().toLowerCase()
    const list: NodeRow[] = []
    for (let i = 0; i < baseRows.length; i += 1) {
      const base = baseRows[i]
      if (keyword && !base.nameLower.includes(keyword)) continue
      const delay =
        activeGroupDelays && base.member.kind !== 'unresolved'
          ? activeGroupDelays.of(base.member)
          : -1
      if (hideUnavailable) {
        const tone = getLatencyTone(delay)
        if (tone === 'untested' || tone === 'bad') continue
      }
      list.push({ ...base, delay })
    }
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
  }, [activeGroupDelays, baseRows, deferredNodeQuery, hideUnavailable, sort])

  const modeLabel =
    currentMode === 'global'
      ? text.modeGlobal
      : currentMode === 'direct'
        ? text.modeDirect
        : text.modeRule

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
        visibleGroups.map(({ entry }) => testGroupDelay(entry.group.name)),
      )
    } finally {
      setTestingAll(false)
    }
  }

  const handleSelectGroup = useCallback(
    (name: string) => updateView({ group: name }),
    [updateView],
  )

  const handleSelectNode = useCallback(
    (groupName: string, proxyName: string) => {
      selectNode(groupName, proxyName)
    },
    [selectNode],
  )

  const handleTestNode = useCallback(
    (groupName: string, member: ResolvedProxyMember) => {
      void testNodeDelay(groupName, member)
    },
    [testNodeDelay],
  )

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
  const activeNow = activeGroup?.group.now ?? ''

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
              {visibleGroups.map(({ entry, nowMember }) => {
                const now = entry.group.now
                const delay =
                  nowMember && nowMember.kind !== 'unresolved'
                    ? (delaysByGroup.get(entry.group.name)?.of(nowMember) ?? -1)
                    : -1
                const subtitle = now
                  ? `${now} · ${formatLatency(delay, undefined, latencyLabels)}`
                  : '--'
                return (
                  <GroupListItem
                    key={entry.group.name}
                    name={entry.group.name}
                    type={entry.group.type}
                    subtitle={subtitle}
                    isActive={entry.group.name === activeGroupName}
                    onSelect={handleSelectGroup}
                  />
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
                        {groupTypeLabel(activeGroup.group.type, t)}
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
                <div className="node-scroll" ref={nodeScrollRef}>
                  {rows.length > 0 ? (
                    <VirtualGrid
                      items={rows}
                      scrollRef={nodeScrollRef}
                      minColWidth={172}
                      rowHeight={78}
                      gap={10}
                      overscan={4}
                      renderItem={(row) => (
                        <NodeCard
                          key={`${row.name}-${row.index}`}
                          groupName={activeGroupName}
                          row={row}
                          isSelected={activeNow === row.name}
                          testing={isNodeTesting(activeGroupName, row.member)}
                          testTitle={text.testGroup}
                          onSelect={handleSelectNode}
                          onTest={handleTestNode}
                        />
                      )}
                    />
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
                    {t('skin.common.nodeCountRatio', {
                      shown: rows.length,
                      total: activeGroup.members.length,
                    })}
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

export const Proxies = () => {
  const { current } = useProfiles()
  return <ProxiesView key={current?.uid ?? 'none'} />
}
