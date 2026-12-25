import { useVirtualizer } from '@tanstack/react-virtual'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { closeAllConnections, closeConnection } from 'tauri-plugin-mihomo-api'

import {
  formatConnectionChains,
  getConnectionProcess,
  getConnectionRule,
  getConnectionStartTime,
} from '@/components/connection/connection-row-view'
import type { ConnectionRuleTarget } from '@/components/connection/use-connection-rule'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useVisibility } from '@/hooks/use-visibility'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import {
  classifyConnectionOutbound,
  connectionHost,
} from '@/skins/shared/connection-summary'
import { formatBytes, formatSpeed } from '@/skins/shared/format'
import {
  SkinConnectionRuleButton,
  SkinConnectionRule,
} from '@/skins/shared/skin-connection-rule'

import { useWpText } from './i18n'
import { EmptyState, Icon, Modal, PageHeader, Segmented } from './primitives'

const ROW_HEIGHT = 36

type SortKey = 'host' | 'chain' | 'up' | 'down' | 'duration'
type SortDir = 'asc' | 'desc'
type ProtoFilter = 'all' | 'tcp' | 'udp'
type PolicyFilter = 'all' | 'proxy' | 'direct'
type ConnTab = 'active' | 'closed'

const durationText = (
  connection: IConnectionsItem,
  now: number,
  text: ReturnType<typeof useWpText>,
  showElapsed: boolean,
) => {
  if (!showElapsed) return '--'
  const start = getConnectionStartTime(connection)
  if (!start) return '--'
  const seconds = Math.max(Math.floor((now - start) / 1000), 0)
  const minutes = Math.floor(seconds / 60)
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}${text.secondsUnit}`
}

const compareText = (left: string, right: string) =>
  left.localeCompare(right, undefined, { numeric: true })

export const Connections = () => {
  const [ruleTarget, setRuleTarget] = useState<ConnectionRuleTarget | null>(
    null,
  )
  const text = useWpText()
  const pageVisible = useVisibility()
  const [paused, setPaused] = useState(false)
  const [tab, setTab] = useState<ConnTab>('active')
  const [proto, setProto] = useState<ProtoFilter>('all')
  const [policy, setPolicy] = useState<PolicyFilter>('all')
  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('duration')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [closeAllOpen, setCloseAllOpen] = useState(false)
  const [closingAll, setClosingAll] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const {
    response: { data: connectionData },
  } = useConnectionData({ enabled: pageVisible && !paused })

  const activeList = useMemo(
    () => connectionData?.activeConnections ?? [],
    [connectionData],
  )
  const closedList = useMemo(
    () => connectionData?.closedConnections ?? [],
    [connectionData],
  )
  const source = tab === 'active' ? activeList : closedList
  const [now, setNow] = useState(() => Date.now())
  const tickEnabled = pageVisible && tab === 'active'

  useEffect(() => {
    if (!tickEnabled) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [tickEnabled])

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const filtered = source.filter((connection) => {
      const network = (connection.metadata.network ?? '').toLowerCase()
      if (proto !== 'all' && network !== proto) return false
      if (
        policy !== 'all' &&
        classifyConnectionOutbound(connection.chains ?? []) !== policy
      ) {
        return false
      }
      if (!keyword) return true
      const host = connectionHost(connection).toLowerCase()
      const ip = (connection.metadata.destinationIP ?? '').toLowerCase()
      const process = getConnectionProcess(connection).toLowerCase()
      const chains = (connection.chains ?? []).join(' ').toLowerCase()
      const rule = getConnectionRule(connection).toLowerCase()
      return (
        host.includes(keyword) ||
        ip.includes(keyword) ||
        process.includes(keyword) ||
        chains.includes(keyword) ||
        rule.includes(keyword)
      )
    })

    const direction = sortDir === 'asc' ? 1 : -1
    const compare = (
      left: IConnectionsItem,
      right: IConnectionsItem,
    ): number => {
      if (sortKey === 'host') {
        return compareText(connectionHost(left), connectionHost(right))
      }
      if (sortKey === 'chain') {
        return compareText(
          formatConnectionChains(left.chains ?? []),
          formatConnectionChains(right.chains ?? []),
        )
      }
      if (sortKey === 'up') return (left.upload ?? 0) - (right.upload ?? 0)
      if (sortKey === 'down') {
        return (left.download ?? 0) - (right.download ?? 0)
      }
      if (tab === 'closed') {
        return getConnectionStartTime(left) - getConnectionStartTime(right)
      }
      const leftElapsed = now - getConnectionStartTime(left)
      const rightElapsed = now - getConnectionStartTime(right)
      return leftElapsed - rightElapsed
    }
    return [...filtered].sort((left, right) => compare(left, right) * direction)
  }, [now, policy, proto, query, sortDir, sortKey, source, tab])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    measureElement: (element) => element.getBoundingClientRect().height,
    overscan: 12,
  })
  const virtualRows = virtualizer.getVirtualItems()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0
  const paddingBottom =
    virtualRows.length > 0
      ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0

  const selected = useMemo(
    () =>
      selectedId
        ? (rows.find((connection) => connection.id === selectedId) ?? null)
        : null,
    [rows, selectedId],
  )
  const selectedClosed = tab === 'closed'

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((previous) => (previous === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortKey(key)
    setSortDir(key === 'host' || key === 'chain' ? 'asc' : 'desc')
  }

  const sortState = (key: SortKey) =>
    key === sortKey
      ? sortDir === 'asc'
        ? 'ascending'
        : 'descending'
      : undefined

  const handleCloseOne = useCallback(async (id: string) => {
    try {
      await mutate(() => closeConnection(id), {
        id: 'close-connection',
        errorNotice: false,
      })
      setSelectedId((current) => (current === id ? null : current))
    } catch (error) {
      showNotice.error(error)
    }
  }, [])

  const handleCloseAll = async () => {
    setClosingAll(true)
    try {
      await mutate(() => closeAllConnections(), {
        id: 'close-all-connections',
        errorNotice: false,
      })
      setSelectedId(null)
      setCloseAllOpen(false)
    } catch (error) {
      showNotice.error(error)
    } finally {
      setClosingAll(false)
    }
  }

  const handleCopy = async () => {
    if (!selected) return
    const lines = [
      `${text.connHost}: ${connectionHost(selected)}`,
      `${text.connPort}: ${selected.metadata.destinationPort}`,
      `${text.connChain}: ${formatConnectionChains(selected.chains ?? [])}`,
      `${text.connRule}: ${getConnectionRule(selected)}`,
      `${text.colUp}: ${formatBytes(selected.upload ?? 0)}`,
      `${text.colDown}: ${formatBytes(selected.download ?? 0)}`,
    ]
    try {
      await writeText(lines.join('\n'))
      showNotice.success(text.connCopied, 2000)
    } catch (error) {
      showNotice.error(error)
    }
  }

  const filtered = proto !== 'all' || policy !== 'all' || query.trim() !== ''
  const clearFilters = () => {
    setProto('all')
    setPolicy('all')
    setQuery('')
    setSelectedId(null)
  }

  const sortButton = (key: SortKey, label: string, numeric?: boolean) => (
    <th scope="col" aria-sort={sortState(key)}>
      <button
        type="button"
        className="th-sort"
        style={numeric ? { justifyContent: 'flex-end' } : undefined}
        onClick={() => toggleSort(key)}
      >
        {label}
        <Icon name="sort" className="sort-icon" />
      </button>
    </th>
  )

  return (
    <div className="content page-content-fill" style={{ paddingTop: 22 }}>
      <PageHeader
        title={text.connectionsTitle}
        style={{ marginBlockEnd: 16 }}
        subtitle={text.connectionsSubtitle}
        actions={
          <>
            <label className="proxy-switch-box">
              <span className="switch-label">{text.autoRefresh}</span>
              <input
                type="checkbox"
                className="switch-input"
                checked={!paused}
                onChange={(event) => setPaused(!event.target.checked)}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-danger-outline"
              onClick={() => setCloseAllOpen(true)}
            >
              {text.closeAll}
            </button>
          </>
        }
      />
      <div className="table-card">
        <div className="table-toolbar">
          <div className="input-icon-wrap">
            <Icon name="search" />
            <input
              type="search"
              className="text-input text-input-sm"
              style={{ inlineSize: 222 }}
              value={query}
              placeholder={text.connectionsSearchPlaceholder}
              aria-label={text.connectionsSearchPlaceholder}
              onChange={(event) => {
                setQuery(event.target.value)
                setSelectedId(null)
              }}
            />
          </div>
          <Segmented
            compact
            label={text.connectionsTitle}
            value={tab}
            onChange={(next) => {
              setTab(next)
              setSelectedId(null)
            }}
            options={[
              {
                value: 'active' as const,
                label: `${text.tabActive} ${activeList.length}`,
              },
              {
                value: 'closed' as const,
                label: `${text.tabClosed} ${closedList.length}`,
              },
            ]}
          />
          <Segmented
            compact
            label={text.colNet}
            value={proto}
            onChange={(next) => {
              setProto(next)
              setSelectedId(null)
            }}
            options={[
              { value: 'all' as const, label: text.protoAll },
              { value: 'tcp' as const, label: 'TCP' },
              { value: 'udp' as const, label: 'UDP' },
            ]}
          />
          <select
            className="select-input select-input-sm"
            style={{ inlineSize: 112, blockSize: 28 }}
            aria-label={text.policyAll}
            value={policy}
            onChange={(event) => setPolicy(event.target.value as PolicyFilter)}
          >
            <option value="all">{text.policyAll}</option>
            <option value="proxy">{text.policyProxy}</option>
            <option value="direct">{text.policyDirect}</option>
          </select>
          <div className="toolbar-spacer">
            <button
              type="button"
              className="text-btn"
              disabled={!filtered}
              onClick={clearFilters}
            >
              {text.resetFilters}
            </button>
            <span className="count-text">
              {text.connectionsShownPrefix}
              {rows.length}
              {text.connectionsShownSuffix}
            </span>
          </div>
        </div>

        <div className={`conn-layout${selected ? '' : ' no-inspector'}`}>
          <div className="conn-left">
            <div className="table-wrap" ref={scrollRef}>
              <table className="data-table" style={{ tableLayout: 'fixed' }}>
                <caption className="sr-only">
                  {text.connectionsSubtitle}
                </caption>
                <colgroup>
                  <col style={{ width: '25%' }} />
                  <col style={{ width: '24%' }} />
                  <col style={{ width: '8%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: 36 }} />
                </colgroup>
                <thead>
                  <tr>
                    {sortButton('host', text.colHost)}
                    {sortButton('chain', text.colChain)}
                    <th scope="col">{text.colNet}</th>
                    {sortButton('up', text.colUp, true)}
                    {sortButton('down', text.colDown, true)}
                    {sortButton('duration', text.colDuration, true)}
                    <th scope="col">{text.colStatus}</th>
                    <th scope="col" aria-label={text.connInspectorTitle} />
                  </tr>
                </thead>
                <tbody>
                  {paddingTop > 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        style={{
                          blockSize: paddingTop,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  ) : null}
                  {virtualRows.map((virtualRow) => {
                    const connection = rows[virtualRow.index]
                    const host = connectionHost(connection)
                    const isSelected = connection.id === selectedId
                    const isUdp =
                      (connection.metadata.network ?? '').toLowerCase() ===
                      'udp'
                    const isClosedTab = tab === 'closed'
                    return (
                      <tr
                        key={connection.id}
                        className={isSelected ? 'is-selected' : undefined}
                        data-index={virtualRow.index}
                        ref={virtualizer.measureElement}
                        onClick={() => setSelectedId(connection.id)}
                      >
                        <th scope="row">
                          <button
                            type="button"
                            className="text-btn"
                            style={{
                              color: 'var(--text-primary)',
                              fontWeight: 500,
                              fontSize: 13,
                              maxInlineSize: '100%',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                            onClick={(event) => {
                              event.stopPropagation()
                              setSelectedId(connection.id)
                            }}
                          >
                            {host || '--'}
                          </button>
                        </th>
                        <td style={{ color: 'var(--text-label)' }}>
                          {formatConnectionChains(connection.chains ?? []) ||
                            '--'}
                        </td>
                        <td>
                          <span
                            className={
                              isUdp ? 'tag tag-cyan' : 'tag tag-neutral'
                            }
                          >
                            {isUdp ? 'UDP' : 'TCP'}
                          </span>
                        </td>
                        <td
                          className="num"
                          style={{ color: 'var(--text-label)' }}
                        >
                          {formatBytes(connection.upload ?? 0)}
                        </td>
                        <td className="num" style={{ fontWeight: 500 }}>
                          {formatBytes(connection.download ?? 0)}
                        </td>
                        <td
                          className="num"
                          style={{ color: 'var(--text-label)' }}
                        >
                          {durationText(
                            connection,
                            now,
                            text,
                            tab === 'active',
                          )}
                        </td>
                        <td>
                          <span
                            className={`status-dot-label ${isClosedTab ? 'text-muted' : 'text-green'}`}
                          >
                            <span
                              className={`dot ${isClosedTab ? 'dot-gray' : 'dot-green'}`}
                            />
                            {isClosedTab
                              ? text.statusClosed
                              : text.statusActive}
                          </span>
                        </td>
                        <td
                          style={{
                            textAlign: 'center',
                            color: 'var(--text-label)',
                            paddingInline: 4,
                          }}
                        >
                          <Icon name="chevron-right" />
                        </td>
                      </tr>
                    )
                  })}
                  {paddingBottom > 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        style={{
                          blockSize: paddingBottom,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {rows.length === 0 ? (
              <div className="overlay-empty">
                {filtered ? (
                  <EmptyState
                    icon="search"
                    title={text.noConnMatch}
                    desc={text.noConnMatchDesc}
                    action={
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={clearFilters}
                      >
                        {text.clearConnFilters}
                      </button>
                    }
                  />
                ) : tab === 'active' ? (
                  <EmptyState
                    icon="activity"
                    title={text.noActiveConnections}
                    desc={text.noActiveConnectionsDesc}
                  />
                ) : (
                  <EmptyState
                    icon="activity"
                    title={text.noClosedConnections}
                    desc={text.noClosedConnectionsDesc}
                  />
                )}
              </div>
            ) : null}
          </div>

          {selected ? (
            <aside
              className="conn-inspector"
              aria-label={text.connInspectorTitle}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span className="card-label">{text.connInspectorTitle}</span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ inlineSize: 24, blockSize: 24 }}
                  aria-label={text.close}
                  onClick={() => setSelectedId(null)}
                >
                  <Icon name="x" />
                </button>
              </div>
              <h2 className="insp-host">{connectionHost(selected) || '--'}</h2>
              <div>
                <span
                  className={
                    selectedClosed
                      ? 'status-badge status-neutral'
                      : 'status-badge status-ok'
                  }
                >
                  {selectedClosed ? text.statusClosed : text.statusActive}
                </span>
              </div>
              <div className="insp-rate-box">
                <div className="insp-rate-cell">
                  <div className="insp-rate-label">{text.connUploadRate}</div>
                  <div className="insp-rate-val">
                    {selectedClosed
                      ? '--'
                      : formatSpeed(selected.curUpload ?? 0)}
                  </div>
                </div>
                <div className="insp-rate-cell">
                  <div className="insp-rate-label">{text.connDownloadRate}</div>
                  <div className="insp-rate-val">
                    {selectedClosed
                      ? '--'
                      : formatSpeed(selected.curDownload ?? 0)}
                  </div>
                </div>
              </div>
              <dl className="insp-dl">
                <div>
                  <dt>{text.connPort}</dt>
                  <dd className="mono">
                    {selected.metadata.destinationPort || '--'}
                  </dd>
                </div>
                <div>
                  <dt>{text.connProcess}</dt>
                  <dd>{getConnectionProcess(selected) || '--'}</dd>
                </div>
                <div>
                  <dt>{text.connChain}</dt>
                  <dd>
                    {formatConnectionChains(selected.chains ?? []) || '--'}
                  </dd>
                </div>
                <div>
                  <dt>{text.connRule}</dt>
                  <dd className="mono">
                    {getConnectionRule(selected) || '--'}
                  </dd>
                </div>
                <div>
                  <dt>{text.connDuration}</dt>
                  <dd>{durationText(selected, now, text, !selectedClosed)}</dd>
                </div>
              </dl>
              <div className="insp-actions">
                <SkinConnectionRuleButton
                  onOpen={setRuleTarget}
                  connection={selected}
                  className="btn btn-secondary btn-sm"
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopy()}
                >
                  <Icon name="copy" />
                  {text.copyConnectionInfo}
                </button>
                {selectedClosed ? null : (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => void handleCloseOne(selected.id)}
                  >
                    <Icon name="x" />
                    {text.closeConnection}
                  </button>
                )}
              </div>
            </aside>
          ) : null}
        </div>
      </div>

      <Modal
        open={closeAllOpen}
        title={text.closeAllDialogTitle}
        description={
          <>
            {text.closeAllDialogDescPrefix}
            <strong style={{ color: 'var(--text-primary)' }}>
              {activeList.length}
            </strong>
            {text.closeAllDialogDescSuffix}
          </>
        }
        size={440}
        onClose={() => setCloseAllOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCloseAllOpen(false)}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={closingAll}
              onClick={() => void handleCloseAll()}
            >
              {text.closeAllConfirm}
            </button>
          </>
        }
      />
      {ruleTarget && (
        <SkinConnectionRule
          Modal={Modal}
          target={ruleTarget}
          onClose={() => setRuleTarget(null)}
        />
      )}
    </div>
  )
}
