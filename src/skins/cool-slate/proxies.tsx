import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { VirtualList, type VirtualListHandle } from '@/components/base'
import { ProviderButton } from '@/components/proxy/provider-button'
import { ProxyChainButton } from '@/components/proxy/proxy-chain-button'
import { ProxyGroups } from '@/components/proxy/proxy-groups'
import { useProfiles } from '@/hooks/use-profiles'
import { groupTypeZh } from '@/skins/shared/labels'
import {
  isTestableMember,
  selectableGroup,
  skinNodes,
  type SkinNode,
  type SkinProxyGroup,
} from '@/skins/shared/proxy-groups'
import { SkinMenu } from '@/skins/shared/skin-menu'
import {
  useSkinGroupDelays,
  useSkinProxies,
} from '@/skins/shared/use-skin-proxies'
import { VirtualGrid } from '@/skins/shared/virtual-grid'
import {
  isIdleChain,
  isInteractableMember,
  type ResolvedProxyMember,
} from '@/types/proxy-view'
import { compareByDelay } from '@/utils/delay'

import { CsIcon } from './icons'
import { useSurgeChinese, useSurgeText } from './text'
import {
  LatencyPill,
  ModeSegmented,
  SearchInput,
  SurgeTopbar,
  TopbarToggles,
} from './ui'

type SortKey = 'default' | 'delay' | 'name'

interface NodeRouteEntry {
  groupName: string
  member: SkinNode
  searchKey: string
}

function nodeRoutes(
  nodes: SkinNode[],
  groups: SkinProxyGroup[],
): NodeRouteEntry[] {
  const routes = new Map<string, { groupName: string; member: SkinNode }>()
  for (const { group, members } of groups) {
    for (const { member } of members) {
      if (member.kind === 'node' && !routes.has(member.node.recordId)) {
        routes.set(member.node.recordId, {
          member,
          groupName: group.name,
        })
      }
    }
  }
  return nodes.map((member) => {
    const route = routes.get(member.node.recordId)
    return {
      member: route?.member ?? member,
      groupName: route?.groupName ?? '',
      searchKey: `${member.ref.name} ${member.node.type}`.toLowerCase(),
    }
  })
}

const readChainMode = () => {
  try {
    return localStorage.getItem('proxy-chain-mode-enabled') === 'true'
  } catch {
    return false
  }
}

const PolicyGroupCard = memo(
  ({
    name,
    type,
    now,
    delayMs,
    timeout,
    testing,
    open,
    zh,
    onToggleMenu,
  }: {
    name: string
    type: string
    now: string | undefined
    delayMs: number
    timeout: number
    testing: boolean
    open: boolean
    zh: boolean
    onToggleMenu: (groupName: string, anchor: HTMLButtonElement) => void
  }) => (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      className={'cs-node-card cs-policy-card' + (open ? ' cs-selected' : '')}
      onClick={(event) => onToggleMenu(name, event.currentTarget)}
    >
      <span className="cs-card-kicker">
        {zh ? groupTypeZh(type) : type}
        <LatencyPill
          delayMs={delayMs}
          timeout={timeout}
          testing={testing}
          zh={zh}
        />
      </span>
      <strong title={name}>{name}</strong>
      <span className="cs-group-current" title={now}>
        {now || '—'}
      </span>
    </button>
  ),
)

const ProxyNodeCard = memo(
  ({
    member,
    groupName,
    canSelect,
    selected,
    testing,
    delayMs,
    timeout,
    zh,
    globalName,
    globalFixed,
    onSelect,
    onTest,
  }: {
    member: SkinNode
    groupName: string
    canSelect: boolean
    selected: boolean
    testing: boolean
    delayMs: number
    timeout: number
    zh: boolean
    globalName?: string
    globalFixed?: string
    onSelect: (groupName: string, proxyName: string, fixed?: string) => void
    onTest: (groupName: string, member: ResolvedProxyMember) => void
  }) => {
    const name = member.ref.name
    const handleTest = useCallback(() => {
      if (!testing) onTest(groupName, member)
    }, [groupName, member, onTest, testing])

    return (
      <div className="cs-node-card-wrap">
        <button
          type="button"
          className={
            'cs-node-card cs-proxy-node' + (selected ? ' cs-selected' : '')
          }
          disabled={!canSelect && testing}
          onClick={() => {
            if (canSelect && globalName) onSelect(globalName, name, globalFixed)
            else handleTest()
          }}
        >
          <span className="cs-card-kicker">
            {member.node.type}
            {selected && <span>✓</span>}
          </span>
          <strong title={name}>{name}</strong>
        </button>
        <LatencyPill
          delayMs={delayMs}
          timeout={timeout}
          testing={testing}
          zh={zh}
          onTest={canSelect && !testing ? handleTest : undefined}
        />
      </div>
    )
  },
)

const MENU_VIRTUALIZE_THRESHOLD = 40
const MENU_ROW_HEIGHT = 32

const PolicyGroupMenu = ({
  menu,
  groupMenu,
  testingAll,
  timeout,
  zh,
  delayOf,
  isGroupTesting,
  isNodeTesting,
  onTestGroup,
  onSelectNode,
  onClose,
}: {
  menu: { name: string; x: number; y: number; anchor: HTMLButtonElement }
  groupMenu: SkinProxyGroup
  testingAll: boolean
  timeout: number
  zh: boolean
  delayOf: (name: string, member: ResolvedProxyMember) => number
  isGroupTesting: (name: string) => boolean
  isNodeTesting: (name: string, member: ResolvedProxyMember) => boolean
  onTestGroup: (name: string) => void
  onSelectNode: (groupName: string, proxyName: string, fixed?: string) => void
  onClose: () => void
}) => {
  const text = useSurgeText()
  const listRef = useRef<VirtualListHandle>(null)
  const { group, members } = groupMenu
  const groupSelectable = selectableGroup(group.type)
  const groupTesting = isGroupTesting(group.name)
  const canTestGroup = useMemo(
    () => members.some(({ member }) => isTestableMember(member)),
    [members],
  )
  const virtualized = members.length > MENU_VIRTUALIZE_THRESHOLD

  useEffect(() => {
    if (!virtualized || !group.now) return
    const selectedIdx = members.findIndex(
      ({ member }) => member.ref.name === group.now,
    )
    if (selectedIdx > 0) {
      listRef.current?.scrollToIndex(selectedIdx, { align: 'center' })
    }
  }, [group.now, members, virtualized])

  const renderMember = (entryIndex: number) => {
    const { member, index } = members[entryIndex]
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
          zh={zh}
        />
      </button>
    )
  }

  return (
    <SkinMenu position={menu} close={onClose}>
      <button
        type="button"
        role="menuitem"
        className="cs-policy-test"
        disabled={testingAll || groupTesting || !canTestGroup}
        onClick={() => onTestGroup(menu.name)}
      >
        <CsIcon name="bolt" size={14} />
        {groupTesting
          ? text('测速中...', 'Testing...')
          : text('延迟测试', 'Latency test')}
      </button>
      <hr />
      {virtualized ? (
        <VirtualList
          ref={listRef}
          count={members.length}
          estimateSize={MENU_ROW_HEIGHT}
          fixedSize
          overscan={8}
          getItemKey={(i) => members[i].index}
          renderItem={renderMember}
          style={{
            height: Math.min(360, members.length * MENU_ROW_HEIGHT),
            minHeight: 0,
          }}
        />
      ) : (
        members.map((_, idx) => renderMember(idx))
      )}
    </SkinMenu>
  )
}

const ProxiesView = () => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const workspaceRef = useRef<HTMLDivElement>(null)
  const {
    groups,
    currentMode,
    proxyView,
    timeout,
    selectNode,
    testNodeDelay,
    testGroupDelay,
    testMembers,
    isNodeTesting,
    isGroupTesting,
    testing: testPending,
    refreshProxy,
  } = useSkinProxies()
  const [menu, setMenu] = useState<{
    name: string
    x: number
    y: number
    anchor: HTMLButtonElement
  } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const groupMenu = useMemo(
    () =>
      menu ? groups.find(({ group }) => group.name === menu.name) : undefined,
    [groups, menu],
  )
  const { current } = useProfiles()
  const [testingAll, setTestingAll] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState('')
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [sort, setSort] = useState<SortKey>('default')
  const [chainMode, setChainMode] = useState(readChainMode)
  const [chainTarget, setChainTarget] = useState<{
    uid: string
    editorMode: string
    mode: string
  }>()
  const editorMode =
    chainTarget &&
    chainTarget.uid === current?.uid &&
    chainTarget.mode === currentMode
      ? chainTarget.editorMode
      : undefined

  const nodes = useMemo(
    () => nodeRoutes(skinNodes(proxyView), groups),
    [proxyView, groups],
  )
  const hasUngrouped = useMemo(
    () => nodes.some((node) => node.groupName === ''),
    [nodes],
  )
  const delaysByGroup = useSkinGroupDelays(groups, hasUngrouped)
  const global = currentMode === 'global' ? proxyView?.global : null

  const groupCards = useMemo(
    () =>
      groups.map(({ group, members }) => ({
        group,
        selectedMember: group.now
          ? members.find(({ member }) => member.ref.name === group.now)?.member
          : undefined,
      })),
    [groups],
  )

  const delayOf = useCallback(
    (name: string, member: ResolvedProxyMember) =>
      delaysByGroup.get(name)?.of(member) ?? -1,
    [delaysByGroup],
  )

  const visible = useMemo(() => {
    const normalized = deferredQuery.trim().toLowerCase()
    const filtered = normalized
      ? nodes.filter(({ searchKey }) => searchKey.includes(normalized))
      : nodes
    if (sort === 'default') return filtered
    const copy = filtered.slice()
    if (sort === 'name') {
      copy.sort((a, b) => a.member.ref.name.localeCompare(b.member.ref.name))
    } else if (sort === 'delay') {
      copy.sort((a, b) =>
        compareByDelay(
          delayOf(a.groupName, a.member),
          delayOf(b.groupName, b.member),
          timeout,
        ),
      )
    }
    return copy
  }, [deferredQuery, delayOf, nodes, sort, timeout])

  const testAll = async () => {
    const batches = new Map<string, SkinNode[]>()
    for (const { groupName, member } of nodes) {
      const batch = batches.get(groupName)
      if (batch) batch.push(member)
      else batches.set(groupName, [member])
    }
    setTestingAll(true)
    try {
      for (const [groupName, members] of batches)
        await testMembers(groupName, members)
      await refreshProxy().catch(console.error)
    } finally {
      setTestingAll(false)
    }
  }

  const applyChainMode = (enabled: boolean) => {
    setChainMode(enabled)
    if (!enabled) setChainTarget(undefined)
    try {
      localStorage.setItem('proxy-chain-mode-enabled', String(enabled))
    } catch {
      // Storage is optional; the session keeps the toggle state.
    }
  }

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

  const handleToggleGroupMenu = useCallback(
    (groupName: string, anchor: HTMLButtonElement) => {
      setMenu((prev) => {
        if (prev?.name === groupName) return null
        const rect = anchor.getBoundingClientRect()
        return {
          name: groupName,
          x: rect.left,
          y: rect.bottom + 5,
          anchor,
        }
      })
    },
    [],
  )

  const handleTestNode = useCallback(
    (groupName: string, member: ResolvedProxyMember) => {
      void testNodeDelay(groupName, member)
    },
    [testNodeDelay],
  )

  const globalSelectable = Boolean(global && selectableGroup(global.type))

  return (
    <div className="cs-page-fill cs-proxies-page">
      <SurgeTopbar
        title={text('代理策略', 'Proxies')}
        meta={text(
          `${groups.length} 个策略组 · ${nodes.length} 个节点`,
          `${groups.length} groups · ${nodes.length} nodes`,
        )}
      >
        <ModeSegmented />
        <ProviderButton />
        <button
          type="button"
          className={`cs-ghost-btn${chainMode ? ' cs-active' : ''}`}
          aria-pressed={chainMode}
          onClick={() => applyChainMode(!chainMode)}
        >
          <CsIcon name="link" size={13} />
          {text('链式代理', 'Chain mode')}
        </button>
        <span className="cs-topbar-divider" />
        <TopbarToggles />
      </SurgeTopbar>
      <div className="cs-workspace" ref={workspaceRef}>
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
        ) : (currentMode === 'rule' || currentMode === 'global') &&
          (groups.length > 0 || nodes.length > 0) ? (
          <>
            <section className="cs-proxy-section">
              <h2 className="cs-panel-title">
                {text('策略组', 'Policy groups')}
                <span className="cs-panel-meta">{groups.length}</span>
              </h2>
              <div className="cs-node-grid">
                {groupCards.map(({ group, selectedMember }) => (
                  <PolicyGroupCard
                    key={group.name}
                    name={group.name}
                    type={group.type}
                    now={group.now}
                    delayMs={
                      selectedMember ? delayOf(group.name, selectedMember) : -1
                    }
                    timeout={timeout}
                    testing={
                      isGroupTesting(group.name) ||
                      (!!selectedMember &&
                        isNodeTesting(group.name, selectedMember))
                    }
                    open={menu?.name === group.name}
                    zh={zh}
                    onToggleMenu={handleToggleGroupMenu}
                  />
                ))}
              </div>
              {menu && groupMenu && (
                <PolicyGroupMenu
                  menu={menu}
                  groupMenu={groupMenu}
                  testingAll={testingAll}
                  timeout={timeout}
                  zh={zh}
                  delayOf={delayOf}
                  isGroupTesting={isGroupTesting}
                  isNodeTesting={isNodeTesting}
                  onTestGroup={(name) => {
                    void testGroupDelay(name)
                  }}
                  onSelectNode={selectNode}
                  onClose={closeMenu}
                />
              )}
            </section>
            <section className="cs-proxy-section">
              <div className="cs-node-toolbar">
                <h2 className="cs-panel-title">
                  {text('代理', 'Proxies')}
                  <span className="cs-panel-meta">{visible.length}</span>
                </h2>
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  placeholder={text(
                    '搜索节点或协议',
                    'Search nodes or protocols',
                  )}
                />
                <div className="cs-segmented">
                  {(['default', 'delay', 'name'] as const).map((key) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={sort === key}
                      className={
                        'cs-seg-btn' + (sort === key ? ' cs-active' : '')
                      }
                      onClick={() => setSort(key)}
                    >
                      {key === 'default'
                        ? text('默认', 'Default')
                        : key === 'delay'
                          ? text('延迟', 'Latency')
                          : text('名称', 'Name')}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="cs-primary-btn"
                  disabled={!nodes.length || testingAll || testPending}
                  onClick={testAll}
                >
                  <CsIcon name="bolt" size={13} />
                  {testingAll
                    ? text('测速中...', 'Testing...')
                    : text('测试全部', 'Test all')}
                </button>
              </div>
              {visible.length > 0 ? (
                <VirtualGrid
                  items={visible}
                  scrollRef={workspaceRef}
                  minColWidth={176}
                  rowHeight={108}
                  gap={10}
                  overscan={4}
                  renderItem={({ member, groupName }) => {
                    const canSelect = Boolean(
                      globalSelectable && global?.name === groupName,
                    )
                    const selected =
                      canSelect && global?.now === member.ref.name
                    const testing =
                      testingAll ||
                      isGroupTesting(groupName) ||
                      isNodeTesting(groupName, member)
                    return (
                      <ProxyNodeCard
                        key={member.node.recordId}
                        member={member}
                        groupName={groupName}
                        canSelect={canSelect}
                        selected={selected}
                        testing={testing}
                        delayMs={delayOf(groupName, member)}
                        timeout={timeout}
                        zh={zh}
                        globalName={global?.name}
                        globalFixed={global?.fixed}
                        onSelect={selectNode}
                        onTest={handleTestNode}
                      />
                    )
                  }}
                />
              ) : (
                <div className="cs-empty">
                  {text('没有匹配的节点', 'No matching nodes')}
                </div>
              )}
            </section>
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
    </div>
  )
}

export const Proxies = () => {
  const { current } = useProfiles()
  return <ProxiesView key={current?.uid ?? 'none'} />
}
