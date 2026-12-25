import {
  Fragment,
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from 'react'
import { closeAllConnections, closeConnection } from 'tauri-plugin-mihomo-api'

import { VirtualList } from '@/components/base'
import type { ConnectionRuleTarget } from '@/components/connection/use-connection-rule'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import {
  classifyConnectionOutbound,
  connectionHost,
} from '@/skins/shared/connection-summary'
import {
  extractRegionCode,
  formatBytes,
  formatSpeed,
} from '@/skins/shared/format'
import {
  SkinConnectionRule,
  SkinConnectionRuleButton,
} from '@/skins/shared/skin-connection-rule'
import { useSecondClock } from '@/skins/shared/use-second-clock'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'

import { CsIcon } from './icons'
import {
  connectionTarget,
  formatClockTime,
  formatDuration,
  reverseChains,
  routeChainLabel,
  useSurgeChinese,
  useSurgeText,
} from './text'
import {
  CsModal,
  ModeSegmented,
  SearchInput,
  SurgeTopbar,
  TopbarToggles,
} from './ui'

type ConnectionTab = 'active' | 'closed'
type ProtoFilter = 'all' | 'tcp' | 'udp'

const CsElapsedDuration = memo(
  ({ start, active }: { start: string; active: boolean }) => {
    const pageVisible = useSkinPageVisible()
    const now = useSecondClock(active && pageVisible)
    return <>{active ? formatDuration(start, now) : '--'}</>
  },
)

const ConnectionsTopbar = memo(({ activeCount }: { activeCount: number }) => {
  const text = useSurgeText()
  const pageVisible = useSkinPageVisible()
  const { response } = useTrafficData({ enabled: pageVisible })
  const down = pageVisible ? (response.data?.down ?? 0) : 0
  const up = pageVisible ? (response.data?.up ?? 0) : 0

  return (
    <SurgeTopbar
      title={text('活跃连接', 'Connections')}
      meta={text(
        `${activeCount} 条活跃 · ↓ ${formatSpeed(down)} ↑ ${formatSpeed(up)}`,
        `${activeCount} active · ↓ ${formatSpeed(down)} ↑ ${formatSpeed(up)}`,
      )}
      live
      monospace
    >
      <ModeSegmented />
      <span className="cs-topbar-divider" />
      <TopbarToggles />
    </SurgeTopbar>
  )
})

const ProtoFilterButtons = ({
  value,
  onChange,
}: {
  value: ProtoFilter
  onChange: (value: ProtoFilter) => void
}) => {
  const text = useSurgeText()
  const options: Array<{ key: ProtoFilter; zh: string; en: string }> = [
    { key: 'all', zh: '全部', en: 'All' },
    { key: 'tcp', zh: 'TCP', en: 'TCP' },
    { key: 'udp', zh: 'UDP', en: 'UDP' },
  ]
  return (
    <div className="cs-segmented">
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={`cs-seg-btn${value === option.key ? ' cs-active' : ''}`}
          onClick={() => onChange(option.key)}
        >
          {text(option.zh, option.en)}
        </button>
      ))}
    </div>
  )
}

const ConnectionRow = memo(
  ({
    connection,
    closed,
    selected,
    closeTitle,
    onSelect,
    onClose,
  }: {
    connection: IConnectionsItem
    closed: boolean
    selected: boolean
    closeTitle: string
    onSelect: (id: string) => void
    onClose: (id: string) => void
  }) => {
    const outbound = classifyConnectionOutbound(connection.chains)
    const chains = connection.chains ?? []
    const ordered = reverseChains(chains)
    const exitNode = chains[0]
    const region = extractRegionCode(exitNode ?? '')
    const host = connectionTarget(connection)
    const rate = (connection.curDownload ?? 0) + (connection.curUpload ?? 0)
    const total = (connection.upload ?? 0) + (connection.download ?? 0)
    const network = (connection.metadata.network || 'tcp').toUpperCase()

    return (
      <div className={`cs-vrow cs-conn-cols${selected ? ' cs-selected' : ''}`}>
        <button
          type="button"
          className="cs-row-select cs-mono"
          onClick={() => onSelect(connection.id)}
        >
          <span className="cs-host-wrap">
            <span className="cs-proto-tag">{network}</span>
            <span
              title={host}
              style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {host}
            </span>
          </span>
        </button>
        <span style={{ color: 'var(--text-secondary)' }}>
          {connection.metadata.process || '--'}
        </span>
        <span className="cs-rule-text">{connection.rule || '--'}</span>
        <span>
          <span
            className={`cs-route-pill${outbound === 'direct' ? ' cs-direct' : outbound === 'reject' ? ' cs-reject' : ''}`}
          >
            {outbound === 'direct'
              ? 'DIRECT'
              : outbound === 'reject'
                ? 'REJECT'
                : ordered.map((chain, index) => (
                    <Fragment key={chain}>
                      {index > 0 ? (
                        <span className="cs-route-sep">→</span>
                      ) : null}
                      {index === ordered.length - 1 && region ? (
                        <span className="cs-region-code">{region}</span>
                      ) : null}
                      {chain}
                    </Fragment>
                  ))}
            {chains.length === 0 ? 'DIRECT' : null}
          </span>
        </span>
        <span
          className="cs-mono cs-align-right"
          style={{
            color:
              closed || rate <= 0
                ? 'var(--text-tertiary)'
                : outbound === 'direct'
                  ? 'var(--green)'
                  : 'var(--accent)',
          }}
        >
          {closed ? '--' : formatSpeed(rate)}
        </span>
        <span
          className="cs-mono cs-align-right"
          style={{ color: 'var(--text-secondary)' }}
        >
          {formatBytes(total)}
        </span>
        <span
          className="cs-mono cs-align-right"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <CsElapsedDuration start={connection.start} active={!closed} />
        </span>
        <span className="cs-align-right">
          {closed ? null : (
            <button
              type="button"
              className="cs-row-close"
              title={closeTitle}
              onClick={(event) => {
                event.stopPropagation()
                onClose(connection.id)
              }}
            >
              ×
            </button>
          )}
        </span>
      </div>
    )
  },
)

export const Connections = () => {
  const [ruleTarget, setRuleTarget] = useState<ConnectionRuleTarget | null>(
    null,
  )
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const pageVisible = useSkinPageVisible()
  const [tab, setTab] = useState<ConnectionTab>('active')
  const [proto, setProto] = useState<ProtoFilter>('all')
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [paused, setPaused] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const {
    response: { data: connections },
    clearClosedConnections,
  } = useConnectionData({ enabled: pageVisible && !paused })

  const activeConnections = connections.activeConnections
  const closedConnections = connections.closedConnections
  const isClosedTab = tab === 'closed'

  const rows = useMemo(() => {
    const source = isClosedTab ? closedConnections : activeConnections
    const normalized = deferredQuery.trim().toLowerCase()
    if (proto === 'all' && !normalized) return source
    return source.filter((connection) => {
      if (proto !== 'all') {
        const network = (connection.metadata.network || '').toLowerCase()
        if (network !== proto) return false
      }
      if (!normalized) return true
      if (connectionHost(connection).toLowerCase().includes(normalized))
        return true
      if (
        (connection.metadata.process ?? '').toLowerCase().includes(normalized)
      )
        return true
      if ((connection.rule ?? '').toLowerCase().includes(normalized))
        return true
      if ((connection.rulePayload ?? '').toLowerCase().includes(normalized))
        return true
      return routeChainLabel(connection.chains ?? [])
        .toLowerCase()
        .includes(normalized)
    })
  }, [activeConnections, closedConnections, deferredQuery, isClosedTab, proto])

  const selected = useMemo(
    () =>
      selectedId
        ? rows.find((connection) => connection.id === selectedId)
        : undefined,
    [rows, selectedId],
  )

  const switchTab = (next: ConnectionTab) => {
    setTab(next)
    setSelectedId(null)
  }

  const onCloseOne = useCallback((id: string) => {
    void mutate(() => closeConnection(id), {
      id: `close-connection:${id}`,
      errorNotice: false,
    }).catch((error: unknown) => {
      showNotice.error(error)
    })
  }, [])

  const onCloseAll = () => {
    void mutate(() => closeAllConnections(), {
      id: 'close-all-connections',
      errorNotice: false,
    }).catch((error: unknown) => {
      showNotice.error(error)
    })
  }

  const closeTitle = zh ? '断开连接' : 'Close connection'
  const selectedChains = selected?.chains ?? []
  const selectedSource = selected
    ? `${selected.metadata.sourceIP}:${selected.metadata.sourcePort} → ${connectionTarget(selected)}`
    : '--'
  const selectedDestination = selected
    ? `${selected.metadata.destinationIP || connectionHost(selected) || '--'}:${selected.metadata.destinationPort || '--'}`
    : '--'
  const selectedClock = selected ? formatClockTime(selected.start) : '--'

  return (
    <>
      <ConnectionsTopbar activeCount={activeConnections.length} />

      <div className="cs-workspace cs-workspace--flush">
        <div className="cs-toolbar-inline">
          <div className="cs-toolbar-group">
            <div className="cs-segmented">
              <button
                type="button"
                className={`cs-seg-btn${tab === 'active' ? ' cs-active' : ''}`}
                onClick={() => switchTab('active')}
              >
                {text('活跃', 'Active')} ({activeConnections.length})
              </button>
              <button
                type="button"
                className={`cs-seg-btn${tab === 'closed' ? ' cs-active' : ''}`}
                onClick={() => switchTab('closed')}
              >
                {text('已关闭', 'Closed')} ({closedConnections.length})
              </button>
            </div>
            <ProtoFilterButtons value={proto} onChange={setProto} />
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={text(
                '搜索主机、进程、规则或节点...',
                'Search host, process, rule or node...',
              )}
            />
          </div>
          <div className="cs-toolbar-group">
            {isClosedTab ? (
              <button
                type="button"
                className="cs-ghost-btn cs-danger"
                disabled={closedConnections.length === 0}
                onClick={clearClosedConnections}
              >
                {text('清空已关闭', 'Clear closed')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`cs-ghost-btn${paused ? ' cs-active' : ''}`}
                  onClick={() => setPaused((value) => !value)}
                >
                  {paused
                    ? text('恢复刷新', 'Resume')
                    : text('暂停刷新', 'Pause')}
                </button>
                <button
                  type="button"
                  className="cs-ghost-btn cs-danger"
                  onClick={onCloseAll}
                >
                  {text('关闭全部', 'Close all')}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="cs-panel cs-panel--fill">
          <div className="cs-vhead cs-conn-cols">
            <span>{text('目标主机', 'Destination')}</span>
            <span>{text('进程', 'Process')}</span>
            <span>{text('命中规则', 'Rule')}</span>
            <span>{text('出站链路', 'Outbound')}</span>
            <span className="cs-align-right">{text('实时速率', 'Rate')}</span>
            <span className="cs-align-right">{text('累计流量', 'Total')}</span>
            <span className="cs-align-right">{text('时长', 'Duration')}</span>
            <span />
          </div>
          {rows.length > 0 ? (
            <VirtualList
              count={rows.length}
              estimateSize={34}
              fixedSize
              getItemKey={(index) => rows[index].id}
              renderItem={(index) => {
                const row = rows[index]
                return (
                  <ConnectionRow
                    connection={row}
                    closed={isClosedTab}
                    selected={selected?.id === row.id}
                    closeTitle={closeTitle}
                    onSelect={setSelectedId}
                    onClose={onCloseOne}
                  />
                )
              }}
              style={{ flex: 1, minHeight: 0 }}
            />
          ) : (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {isClosedTab
                  ? text('暂无已关闭连接记录', 'No closed connections yet')
                  : text('当前没有活跃连接', 'No active connections')}
              </span>
              <span>
                {text(
                  '新流量通过内核转发后会实时出现在这里',
                  'Live traffic appears here as soon as the core routes it',
                )}
              </span>
            </div>
          )}
        </div>

        <div className="cs-panel">
          <div className="cs-panel-header cs-bordered">
            <span className="cs-panel-title">
              {text('选中连接详情', 'Connection detail')}
            </span>
            <span className="cs-panel-meta cs-mono">
              {selected
                ? `${selected.metadata.type || selected.metadata.network || '--'} · ${selected.metadata.network || '--'}`
                : '--'}
            </span>
          </div>
          {selected ? (
            <>
              <div className="cs-inspector-grid">
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {text('源地址 → 目标地址', 'Source → destination')}
                  </span>
                  <span className="cs-insp-val" title={selectedSource}>
                    {selectedSource}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {text('目标 IP 与端口', 'Destination IP & port')}
                  </span>
                  <span className="cs-insp-val" title={selectedDestination}>
                    {selectedDestination}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {text('开始时间 · 持续时长', 'Started · duration')}
                  </span>
                  <span className="cs-insp-val">
                    {selectedClock} ·{' '}
                    <CsElapsedDuration
                      start={selected.start}
                      active={!isClosedTab}
                    />
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {text('完整命中规则', 'Matched rule')}
                  </span>
                  <span
                    className="cs-insp-val"
                    title={`${selected.rule}${selected.rulePayload ? ` (${selected.rulePayload})` : ''}`}
                  >
                    {selected.rule}
                    {selected.rulePayload ? ` (${selected.rulePayload})` : ''}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {text('出站链路', 'Outbound chain')}
                  </span>
                  <span
                    className="cs-insp-val"
                    title={routeChainLabel(selectedChains)}
                  >
                    {routeChainLabel(selectedChains)}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {text('进程 / 流量', 'Process / traffic')}
                  </span>
                  <span className="cs-insp-val">
                    {selected.metadata.process || '--'} ·{' '}
                    {formatBytes(
                      (selected.upload ?? 0) + (selected.download ?? 0),
                    )}
                  </span>
                </div>
              </div>
              <div className="cs-panel-header" style={{ paddingTop: 0 }}>
                <SkinConnectionRuleButton
                  onOpen={setRuleTarget}
                  connection={selected}
                  className="cs-ghost-btn"
                />
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(connectionHost(selected))
                      .then(() =>
                        showNotice.success(
                          text('已复制目标主机', 'Host copied'),
                          1500,
                        ),
                      )
                      .catch((error: unknown) => showNotice.error(error))
                  }}
                >
                  <CsIcon name="file" size={12} />
                  {text('复制主机', 'Copy host')}
                </button>
                {isClosedTab ? null : (
                  <button
                    type="button"
                    className="cs-ghost-btn cs-danger"
                    onClick={() => onCloseOne(selected.id)}
                  >
                    {text('断开该连接', 'Close connection')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {text('未选择连接', 'No connection selected')}
              </span>
              <span>
                {text(
                  '在上方列表点击主机名即可查看该连接的完整信息',
                  'Pick a host in the table above to inspect that connection',
                )}
              </span>
            </div>
          )}
        </div>
      </div>
      {ruleTarget && (
        <SkinConnectionRule
          Modal={CsModal}
          target={ruleTarget}
          onClose={() => setRuleTarget(null)}
        />
      )}
    </>
  )
}
