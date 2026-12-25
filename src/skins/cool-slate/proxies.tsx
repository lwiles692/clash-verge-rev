import { useCallback, useMemo, useState } from 'react'

import { ProviderButton } from '@/components/proxy/provider-button'
import { ProxyChainButton } from '@/components/proxy/proxy-chain-button'
import { ProxyGroups } from '@/components/proxy/proxy-groups'
import { useProfiles } from '@/hooks/use-profiles'
import { groupTypeZh } from '@/skins/shared/labels'
import {
  skinNodes,
  isTestableMember,
  selectableGroup,
  type SkinNode,
  type SkinProxyGroup,
} from '@/skins/shared/proxy-groups'
import { SkinMenu } from '@/skins/shared/skin-menu'
import {
  useSkinGroupDelays,
  useSkinProxies,
} from '@/skins/shared/use-skin-proxies'
import {
  isIdleChain,
  isInteractableMember,
  type ResolvedProxyMember,
} from '@/types/proxy-view'
import { compareByDelay } from '@/utils/delay'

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

function nodeRoutes(nodes: SkinNode[], groups: SkinProxyGroup[]) {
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
  return nodes.map(
    (member) =>
      routes.get(member.node.recordId) ?? {
        member,
        groupName: '',
      },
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
  const groupMenu = groups.find(({ group }) => group.name === menu?.name)
  const { current } = useProfiles()
  const [testingAll, setTestingAll] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState('')
  const [query, setQuery] = useState('')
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
  const delaysByGroup = useSkinGroupDelays(
    groups,
    nodes.some((node) => node.groupName === ''),
  )
  const global = currentMode === 'global' ? proxyView?.global : null
  const delayOf = (name: string, member: ResolvedProxyMember) =>
    delaysByGroup.get(name)?.of(member) ?? -1
  const normalized = query.trim().toLowerCase()
  const visible = nodes.filter(
    ({ member }) =>
      !normalized ||
      (member.ref.name + ' ' + member.node.type)
        .toLowerCase()
        .includes(normalized),
  )
  if (sort === 'name')
    visible.sort((a, b) => a.member.ref.name.localeCompare(b.member.ref.name))
  if (sort === 'delay')
    visible.sort((a, b) =>
      compareByDelay(
        delayOf(a.groupName, a.member),
        delayOf(b.groupName, b.member),
        timeout,
      ),
    )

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
      <div className="cs-workspace">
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
                {groups.map(({ group, members }) => {
                  const selected = members.find(
                    ({ member }) => member.ref.name === group.now,
                  )
                  const open = menu?.name === group.name
                  return (
                    <button
                      type="button"
                      key={group.name}
                      aria-haspopup="menu"
                      aria-expanded={open}
                      className={
                        'cs-node-card cs-policy-card' +
                        (open ? ' cs-selected' : '')
                      }
                      onClick={(event) => {
                        if (open) {
                          closeMenu()
                          return
                        }
                        const anchor = event.currentTarget
                        const rect = anchor.getBoundingClientRect()
                        setMenu({
                          name: group.name,
                          x: rect.left,
                          y: rect.bottom + 5,
                          anchor,
                        })
                      }}
                    >
                      <span className="cs-card-kicker">
                        {text(groupTypeZh(group.type), group.type)}
                        <LatencyPill
                          delayMs={
                            selected ? delayOf(group.name, selected.member) : -1
                          }
                          timeout={timeout}
                          testing={
                            isGroupTesting(group.name) ||
                            (!!selected &&
                              isNodeTesting(group.name, selected.member))
                          }
                        />
                      </span>
                      <strong title={group.name}>{group.name}</strong>
                      <span className="cs-group-current" title={group.now}>
                        {group.now || '—'}
                      </span>
                    </button>
                  )
                })}
              </div>
              {menu && groupMenu && (
                <SkinMenu position={menu} close={closeMenu}>
                  <button
                    type="button"
                    role="menuitem"
                    className="cs-policy-test"
                    disabled={
                      testingAll ||
                      isGroupTesting(menu.name) ||
                      !groupMenu.members.some(({ member }) =>
                        isTestableMember(member),
                      )
                    }
                    onClick={() => void testGroupDelay(menu.name)}
                  >
                    <CsIcon name="bolt" size={14} />
                    {isGroupTesting(menu.name)
                      ? text('测速中...', 'Testing...')
                      : text('延迟测试', 'Latency test')}
                  </button>
                  <hr />
                  {groupMenu.members.map(({ member, index }) => {
                    const { group } = groupMenu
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
                          !selectableGroup(group.type) ||
                          !isInteractableMember(member) ||
                          isIdleChain(member)
                        }
                        onClick={() => {
                          selectNode(group.name, name, group.fixed)
                          closeMenu()
                        }}
                      >
                        <span>{checked ? '✓' : ''}</span>
                        <span title={name}>{name}</span>
                        <LatencyPill
                          delayMs={delayOf(group.name, member)}
                          timeout={timeout}
                          testing={
                            isGroupTesting(group.name) ||
                            isNodeTesting(group.name, member)
                          }
                        />
                      </button>
                    )
                  })}
                </SkinMenu>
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
              <div className="cs-node-grid">
                {visible.map(({ member, groupName }) => {
                  const name = member.ref.name
                  const canSelect =
                    global &&
                    global.name === groupName &&
                    selectableGroup(global.type)
                  const selected = canSelect && global.now === name
                  const testing =
                    testingAll ||
                    isGroupTesting(groupName) ||
                    isNodeTesting(groupName, member)
                  const test = () => {
                    if (!testing) void testNodeDelay(groupName, member)
                  }
                  return (
                    <div
                      key={member.node.recordId}
                      className="cs-node-card-wrap"
                    >
                      <button
                        type="button"
                        className={
                          'cs-node-card cs-proxy-node' +
                          (selected ? ' cs-selected' : '')
                        }
                        disabled={!canSelect && testing}
                        onClick={() => {
                          if (canSelect)
                            selectNode(global.name, name, global.fixed)
                          else test()
                        }}
                      >
                        <span className="cs-card-kicker">
                          {member.node.type}
                          {selected && <span>✓</span>}
                        </span>
                        <strong title={name}>{name}</strong>
                      </button>
                      <LatencyPill
                        delayMs={delayOf(groupName, member)}
                        timeout={timeout}
                        testing={testing}
                        onTest={canSelect && !testing ? test : undefined}
                      />
                    </div>
                  )
                })}
              </div>
              {!visible.length && (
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
