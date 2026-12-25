import {
  Fragment,
  memo,
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { closeAllConnections, closeConnection } from 'tauri-plugin-mihomo-api'

import { VirtualList, type SearchState } from '@/components/base'
import {
  getConnectionDestination,
  getConnectionHost,
  getConnectionProcess,
  getConnectionRule,
  getConnectionSource,
  getConnectionStartTime,
  getConnectionTypeLabel,
} from '@/components/connection/connection-row-view'
import type { ConnectionRuleTarget } from '@/components/connection/use-connection-rule'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useConnectionSetting } from '@/hooks/use-connection-setting'
import { usePageSearch } from '@/hooks/use-page-search'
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
import { SkinConnectionColumnsModal } from '@/skins/shared/skin-connection-columns-modal'
import {
  SkinConnectionRule,
  SkinConnectionRuleButton,
} from '@/skins/shared/skin-connection-rule'
import { SkinSearchOptions } from '@/skins/shared/skin-search-options'
import {
  useConnectionColumns,
  type SkinConnectionColumn,
  type SkinConnectionColumnId,
  type SkinConnectionColumnItem,
} from '@/skins/shared/use-connection-columns'
import { useSecondClock } from '@/skins/shared/use-second-clock'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import { buildRegex, compileStringMatcher } from '@/utils/search-matcher'

import { CsIcon } from './icons'
import {
  formatClockTime,
  formatDuration,
  reverseChains,
  routeChainLabel,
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
type ConfirmAction = 'close-all' | 'clear-closed'

interface ConnectionSort {
  id: SkinConnectionColumnId
  desc: boolean
}

const CONN_GRID_GAP = 12
const CLOSE_TRACK = '30px'
const CLOSE_MIN = 30
const TABLE_PADDING = 34

const columnTrackWidth = (column: SkinConnectionColumnItem) =>
  Math.max(column.minWidth ?? 0, Math.round(column.effectiveWidth))

type ListOrderKey = 'default' | 'uploadSpeed' | 'downloadSpeed'

const LIST_ORDER_KEYS: readonly ListOrderKey[] = [
  'default',
  'uploadSpeed',
  'downloadSpeed',
]

const LIST_ORDER_LABEL_KEYS = {
  default: 'connections.components.order.default',
  uploadSpeed: 'connections.components.order.uploadSpeed',
  downloadSpeed: 'connections.components.order.downloadSpeed',
} as const

const FLEX_COLUMN_WEIGHTS: Record<string, string> = {
  host: '2.3fr',
  process: '1fr',
  rule: '1.1fr',
  chains: '1.8fr',
  source: '1.1fr',
  destination: '1.1fr',
}

const CS_CONNECTION_COLUMNS: SkinConnectionColumn[] = [
  {
    id: 'host',
    labelKey: 'connections.components.fields.host',
    defaultVisible: true,
    width: 190,
    minWidth: 110,
    sortable: true,
  },
  {
    id: 'process',
    labelKey: 'connections.components.fields.process',
    defaultVisible: true,
    width: 130,
    minWidth: 80,
    sortable: true,
  },
  {
    id: 'rule',
    labelKey: 'connections.components.fields.rule',
    defaultVisible: true,
    width: 140,
    minWidth: 90,
    sortable: true,
  },
  {
    id: 'chains',
    labelKey: 'connections.components.fields.chains',
    defaultVisible: true,
    width: 170,
    minWidth: 110,
    sortable: true,
  },
  {
    id: 'rate',
    labelKey: 'skin.coolSlate.rate',
    defaultVisible: true,
    width: 78,
    minWidth: 70,
    align: 'right',
    sortable: true,
  },
  {
    id: 'total',
    labelKey: 'skin.coolSlate.total',
    defaultVisible: true,
    width: 88,
    minWidth: 76,
    align: 'right',
    sortable: true,
  },
  {
    id: 'duration',
    labelKey: 'skin.common.colDuration',
    defaultVisible: true,
    width: 70,
    minWidth: 62,
    align: 'right',
    sortable: true,
  },
  {
    id: 'time',
    labelKey: 'connections.components.fields.time',
    defaultVisible: false,
    width: 110,
    minWidth: 80,
    sortable: true,
  },
  {
    id: 'upload',
    labelKey: 'shared.labels.uploaded',
    defaultVisible: false,
    width: 80,
    minWidth: 68,
    align: 'right',
    sortable: true,
  },
  {
    id: 'download',
    labelKey: 'shared.labels.downloaded',
    defaultVisible: false,
    width: 80,
    minWidth: 68,
    align: 'right',
    sortable: true,
  },
  {
    id: 'ulSpeed',
    labelKey: 'connections.components.fields.ulSpeed',
    defaultVisible: false,
    width: 84,
    minWidth: 70,
    align: 'right',
    sortable: true,
  },
  {
    id: 'dlSpeed',
    labelKey: 'connections.components.fields.dlSpeed',
    defaultVisible: false,
    width: 84,
    minWidth: 70,
    align: 'right',
    sortable: true,
  },
  {
    id: 'network',
    labelKey: 'skin.common.colNet',
    defaultVisible: false,
    width: 64,
    minWidth: 56,
    sortable: true,
  },
  {
    id: 'type',
    labelKey: 'connections.components.fields.type',
    defaultVisible: false,
    width: 76,
    minWidth: 62,
    sortable: true,
  },
  {
    id: 'source',
    labelKey: 'connections.components.fields.source',
    defaultVisible: false,
    width: 130,
    minWidth: 100,
    sortable: true,
  },
  {
    id: 'destination',
    labelKey: 'connections.components.fields.destination',
    defaultVisible: false,
    width: 140,
    minWidth: 100,
    sortable: true,
  },
]

const connectionSortValue = (
  id: SkinConnectionColumnId,
  connection: IConnectionsItem,
  closed: boolean,
  now: number,
): string | number => {
  switch (id) {
    case 'host':
      return getConnectionHost(connection)
    case 'process':
      return getConnectionProcess(connection)
    case 'rule':
      return getConnectionRule(connection)
    case 'chains':
      return routeChainLabel(connection.chains ?? [])
    case 'rate':
      return closed
        ? -1
        : (connection.curDownload ?? 0) + (connection.curUpload ?? 0)
    case 'total':
      return (connection.upload ?? 0) + (connection.download ?? 0)
    case 'upload':
      return connection.upload ?? 0
    case 'download':
      return connection.download ?? 0
    case 'ulSpeed':
      return closed ? -1 : (connection.curUpload ?? 0)
    case 'dlSpeed':
      return closed ? -1 : (connection.curDownload ?? 0)
    case 'duration': {
      const startedAt = getConnectionStartTime(connection)
      return closed ? startedAt : Math.max(0, now - startedAt)
    }
    case 'time':
      return getConnectionStartTime(connection)
    case 'network':
      return connection.metadata.network || 'tcp'
    case 'type':
      return getConnectionTypeLabel(connection)
    case 'source':
      return getConnectionSource(connection)
    case 'destination':
      return getConnectionDestination(connection)
    default:
      return ''
  }
}

const CsElapsedDuration = memo(
  ({ start, active }: { start: string; active: boolean }) => {
    const pageVisible = useSkinPageVisible()
    const now = useSecondClock(active && pageVisible)
    return <>{active ? formatDuration(start, now) : '--'}</>
  },
)

const ConnectionsTopbar = memo(({ activeCount }: { activeCount: number }) => {
  const { t } = useTranslation()
  const pageVisible = useSkinPageVisible()
  const { response } = useTrafficData({ enabled: pageVisible })
  const down = pageVisible ? (response.data?.down ?? 0) : 0
  const up = pageVisible ? (response.data?.up ?? 0) : 0

  return (
    <SurgeTopbar
      title={t('layout.components.navigation.tabs.connections')}
      meta={t('skin.common.activeSummary', {
        n: activeCount,
        down: formatSpeed(down),
        up: formatSpeed(up),
      })}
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
  const { t } = useTranslation()
  const options: Array<{ key: ProtoFilter; label: string }> = [
    { key: 'all', label: t('skin.common.all') },
    { key: 'tcp', label: 'TCP' },
    { key: 'udp', label: 'UDP' },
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
          {option.label}
        </button>
      ))}
    </div>
  )
}

const ChainsPill = memo(
  ({
    chains,
    outbound,
  }: {
    chains: string[]
    outbound: ReturnType<typeof classifyConnectionOutbound>
  }) => {
    const ordered = reverseChains(chains)
    const region = extractRegionCode(chains[0] ?? '')
    return (
      <span
        className={`cs-route-pill${outbound === 'direct' ? ' cs-direct' : outbound === 'reject' ? ' cs-reject' : ''}`}
      >
        {outbound === 'direct'
          ? 'DIRECT'
          : outbound === 'reject'
            ? 'REJECT'
            : ordered.map((chain, index) => (
                <Fragment key={chain}>
                  {index > 0 ? <span className="cs-route-sep">→</span> : null}
                  {index === ordered.length - 1 && region ? (
                    <span className="cs-region-code">{region}</span>
                  ) : null}
                  {chain}
                </Fragment>
              ))}
        {chains.length === 0 ? 'DIRECT' : null}
      </span>
    )
  },
)

const ConnectionCell = memo(
  ({
    columnId,
    connection,
    closed,
    onSelect,
  }: {
    columnId: SkinConnectionColumnId
    connection: IConnectionsItem
    closed: boolean
    onSelect: (id: string) => void
  }) => {
    const outbound = classifyConnectionOutbound(connection.chains)
    const chains = connection.chains ?? []
    const rate = (connection.curDownload ?? 0) + (connection.curUpload ?? 0)
    const total = (connection.upload ?? 0) + (connection.download ?? 0)
    const mono = 'cs-mono'

    switch (columnId) {
      case 'host': {
        const host = getConnectionHost(connection)
        const network = (connection.metadata.network || 'tcp').toUpperCase()
        return (
          <button
            type="button"
            className={`cs-row-select ${mono}`}
            onClick={(event) => {
              event.stopPropagation()
              onSelect(connection.id)
            }}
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
        )
      }
      case 'process':
        return (
          <span style={{ color: 'var(--text-secondary)' }}>
            {getConnectionProcess(connection) || '--'}
          </span>
        )
      case 'rule':
        return (
          <span className="cs-rule-text">
            {getConnectionRule(connection) || '--'}
          </span>
        )
      case 'chains':
        return (
          <span>
            <ChainsPill chains={chains} outbound={outbound} />
          </span>
        )
      case 'rate':
        return (
          <span
            className={`${mono} cs-align-right`}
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
        )
      case 'total':
        return (
          <span
            className={`${mono} cs-align-right`}
            style={{ color: 'var(--text-secondary)' }}
          >
            {formatBytes(total)}
          </span>
        )
      case 'duration':
        return (
          <span
            className={`${mono} cs-align-right`}
            style={{ color: 'var(--text-tertiary)' }}
          >
            <CsElapsedDuration start={connection.start} active={!closed} />
          </span>
        )
      case 'time':
        return (
          <span className={`${mono}`} style={{ color: 'var(--text-tertiary)' }}>
            {formatClockTime(connection.start)}
          </span>
        )
      case 'upload':
        return (
          <span
            className={`${mono} cs-align-right`}
            style={{ color: 'var(--text-secondary)' }}
          >
            {formatBytes(connection.upload ?? 0)}
          </span>
        )
      case 'download':
        return (
          <span
            className={`${mono} cs-align-right`}
            style={{ color: 'var(--text-secondary)' }}
          >
            {formatBytes(connection.download ?? 0)}
          </span>
        )
      case 'ulSpeed':
        return (
          <span
            className={`${mono} cs-align-right`}
            style={{ color: 'var(--text-tertiary)' }}
          >
            {closed ? '--' : formatSpeed(connection.curUpload ?? 0)}
          </span>
        )
      case 'dlSpeed':
        return (
          <span
            className={`${mono} cs-align-right`}
            style={{ color: 'var(--text-tertiary)' }}
          >
            {closed ? '--' : formatSpeed(connection.curDownload ?? 0)}
          </span>
        )
      case 'network':
        return (
          <span className={mono}>
            {(connection.metadata.network || 'tcp').toUpperCase()}
          </span>
        )
      case 'type':
        return (
          <span style={{ color: 'var(--text-secondary)' }}>
            {getConnectionTypeLabel(connection)}
          </span>
        )
      case 'source':
        return <span className={mono}>{getConnectionSource(connection)}</span>
      case 'destination':
        return (
          <span className={mono}>{getConnectionDestination(connection)}</span>
        )
      default:
        return null
    }
  },
)

const ConnectionRow = memo(
  ({
    connection,
    closed,
    selected,
    visibleColumns,
    closeTitle,
    onSelect,
    onClose,
  }: {
    connection: IConnectionsItem
    closed: boolean
    selected: boolean
    visibleColumns: SkinConnectionColumnItem[]
    closeTitle: string
    onSelect: (id: string) => void
    onClose: (id: string) => void
  }) => (
    <div
      className={`cs-vrow cs-conn-cols${selected ? ' cs-selected' : ''}`}
      onClick={() => onSelect(connection.id)}
    >
      {visibleColumns.map((column) => (
        <ConnectionCell
          key={column.id}
          columnId={column.id}
          connection={connection}
          closed={closed}
          onSelect={onSelect}
        />
      ))}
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
  ),
)

const ConnectionCard = memo(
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
    const rate = (connection.curDownload ?? 0) + (connection.curUpload ?? 0)
    const total = (connection.upload ?? 0) + (connection.download ?? 0)
    const host = getConnectionHost(connection)
    const network = (connection.metadata.network || 'tcp').toUpperCase()
    const process = getConnectionProcess(connection)
    const rule = getConnectionRule(connection)

    return (
      <div
        className={`cs-conn-card${selected ? ' cs-selected' : ''}`}
        onClick={() => onSelect(connection.id)}
      >
        <div className="cs-conn-card-main">
          <button
            type="button"
            className="cs-conn-card-host cs-mono"
            title={host}
            onClick={(event) => {
              event.stopPropagation()
              onSelect(connection.id)
            }}
          >
            <span className="cs-proto-tag">{network}</span>
            <span className="cs-kv-text">{host}</span>
          </button>
          <span
            className="cs-mono cs-conn-card-rate"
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
          <span className="cs-mono cs-conn-card-total">
            {formatBytes(total)}
          </span>
          <span className="cs-mono cs-conn-card-dur">
            <CsElapsedDuration start={connection.start} active={!closed} />
          </span>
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
        </div>
        <div className="cs-conn-card-sub">
          <span
            className={`cs-route-pill${outbound === 'direct' ? ' cs-direct' : outbound === 'reject' ? ' cs-reject' : ''}`}
            title={routeChainLabel(chains)}
          >
            {outbound === 'direct'
              ? 'DIRECT'
              : outbound === 'reject'
                ? 'REJECT'
                : ordered.join(' → ') || '--'}
          </span>
          <span className="cs-conn-card-meta" title={`${process} · ${rule}`}>
            {process || '--'} · {rule || '--'}
          </span>
        </div>
      </div>
    )
  },
)

export const Connections = () => {
  const { t } = useTranslation()
  const { searchState, match, onSearch } = usePageSearch('connections')
  const [ruleTarget, setRuleTarget] = useState<ConnectionRuleTarget | null>(
    null,
  )
  const pageVisible = useSkinPageVisible()
  const [tab, setTab] = useState<ConnectionTab>('active')
  const [proto, setProto] = useState<ProtoFilter>('all')
  const [paused, setPaused] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sort, setSort] = useState<ConnectionSort | null>(null)
  const [listOrder, setListOrder] = useState<ListOrderKey>('default')
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null)
  const [confirmPending, setConfirmPending] = useState(false)
  const [setting, setSetting] = useConnectionSetting()
  const isListLayout = setting.layout === 'list'

  const {
    columns,
    columnWidths,
    visibleColumns,
    toggleVisibility,
    setOrder,
    setColumnWidth,
    reset,
  } = useConnectionColumns({
    storageKey: 'cs-connections-columns',
    allColumns: CS_CONNECTION_COLUMNS,
  })

  const {
    response: { data: connections },
    clearClosedConnections,
  } = useConnectionData({ enabled: pageVisible && !paused })

  const activeConnections = connections.activeConnections
  const closedConnections = connections.closedConnections
  const isClosedTab = tab === 'closed'
  const hasSearch = searchState.text.trim() !== ''
  const hasFilters = proto !== 'all' || hasSearch

  const applySearch = useCallback(
    (next: SearchState) => {
      onSearch(compileStringMatcher(next.text, next).matcher, next)
    },
    [onSearch],
  )
  const invalidRegex = useMemo(
    () =>
      searchState.useRegularExpression &&
      searchState.text.length > 0 &&
      !buildRegex(searchState.text, searchState.matchCase ? '' : 'i'),
    [searchState],
  )

  const rows = useMemo(() => {
    const source = isClosedTab ? closedConnections : activeConnections
    return source.filter((connection) => {
      if (proto !== 'all') {
        const network = (connection.metadata.network || '').toLowerCase()
        if (network !== proto) return false
      }
      if (!hasSearch) return true
      return (
        match(connection.metadata.host || '') ||
        match(connection.metadata.destinationIP || '') ||
        match(getConnectionProcess(connection)) ||
        (connection.chains ?? []).some((chain) => match(chain)) ||
        match(getConnectionRule(connection)) ||
        match(getConnectionSource(connection)) ||
        match(getConnectionDestination(connection))
      )
    })
  }, [
    activeConnections,
    closedConnections,
    hasSearch,
    isClosedTab,
    match,
    proto,
  ])

  const sortedRows = useMemo(() => {
    if (isListLayout) {
      const list = rows.slice()
      if (listOrder === 'uploadSpeed') {
        list.sort((a, b) => (b.curUpload ?? 0) - (a.curUpload ?? 0))
      } else if (listOrder === 'downloadSpeed') {
        list.sort((a, b) => (b.curDownload ?? 0) - (a.curDownload ?? 0))
      } else {
        list.sort(
          (a, b) => getConnectionStartTime(b) - getConnectionStartTime(a),
        )
      }
      return list
    }
    if (!sort) return rows
    const direction = sort.desc ? -1 : 1
    const now = Date.now()
    return rows
      .map((connection) => ({
        connection,
        key: connectionSortValue(sort.id, connection, isClosedTab, now),
      }))
      .sort((a, b) => {
        const order =
          typeof a.key === 'number' && typeof b.key === 'number'
            ? a.key - b.key
            : String(a.key).localeCompare(String(b.key))
        return order * direction
      })
      .map((entry) => entry.connection)
  }, [isClosedTab, isListLayout, listOrder, rows, sort])

  const gridStyle = useMemo(() => {
    const tracks = visibleColumns.map((column) => {
      const width = columnTrackWidth(column)
      if (columnWidths[column.id] !== undefined) return `${width}px`
      const weight = FLEX_COLUMN_WEIGHTS[column.id]
      return weight ? `minmax(${width}px, ${weight})` : `${width}px`
    })
    const minWidth =
      visibleColumns.reduce(
        (sum, column) => sum + columnTrackWidth(column),
        0,
      ) +
      visibleColumns.length * CONN_GRID_GAP +
      CLOSE_MIN +
      TABLE_PADDING
    return {
      '--cs-conn-template': `${tracks.join(' ')} ${CLOSE_TRACK}`,
      minWidth,
    } as CSSProperties
  }, [columnWidths, visibleColumns])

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

  const toggleSort = useCallback((id: SkinConnectionColumnId) => {
    setSort((current) => {
      if (!current || current.id !== id) return { id, desc: false }
      if (!current.desc) return { id, desc: true }
      return null
    })
  }, [])

  const startColumnResize = useCallback(
    (
      event: ReactPointerEvent<HTMLElement>,
      column: SkinConnectionColumnItem,
    ) => {
      event.preventDefault()
      event.stopPropagation()
      const startX = event.clientX
      const startWidth =
        event.currentTarget.parentElement?.getBoundingClientRect().width ??
        column.effectiveWidth
      const onMove = (moveEvent: PointerEvent) => {
        setColumnWidth(column.id, startWidth + (moveEvent.clientX - startX))
      }
      const stop = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', stop)
        window.removeEventListener('pointercancel', stop)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
    },
    [setColumnWidth],
  )

  const resetFilters = () => {
    setProto('all')
    applySearch({
      text: '',
      matchCase: false,
      matchWholeWord: false,
      useRegularExpression: false,
    })
  }

  const onCloseOne = useCallback((id: string) => {
    void mutate(() => closeConnection(id), {
      id: `close-connection:${id}`,
      errorNotice: false,
    }).catch((error: unknown) => {
      showNotice.error(error)
    })
  }, [])

  const runConfirmAction = async () => {
    if (confirmPending || !confirmAction) return
    setConfirmPending(true)
    try {
      if (confirmAction === 'close-all') {
        await mutate(() => closeAllConnections(), {
          id: 'close-all-connections',
          errorNotice: false,
        })
      } else {
        clearClosedConnections()
      }
      setConfirmAction(null)
    } catch (error) {
      showNotice.error(error)
    } finally {
      setConfirmPending(false)
    }
  }

  const closeTitle = t('connections.components.actions.closeConnection')
  const selectedChains = selected?.chains ?? []
  const selectedSource = selected
    ? `${getConnectionSource(selected)} → ${getConnectionHost(selected)}`
    : '--'
  const selectedDestination = selected
    ? getConnectionDestination(selected)
    : '--'
  const selectedRule = selected ? getConnectionRule(selected) : '--'
  const selectedProcess = selected ? getConnectionProcess(selected) : ''
  const selectedClock = selected ? formatClockTime(selected.start) : '--'

  const emptyState = (
    <div className="cs-empty">
      {hasFilters ? (
        <>
          <span className="cs-empty-title">{t('skin.common.noConnMatch')}</span>
          <span>{t('skin.coolSlate.noConnectionsFiltered')}</span>
          <button type="button" className="cs-ghost-btn" onClick={resetFilters}>
            {t('skin.common.resetFilters')}
          </button>
        </>
      ) : (
        <>
          <span className="cs-empty-title">
            {isClosedTab
              ? t('skin.common.noClosedConnections')
              : t('skin.common.noActiveConnections')}
          </span>
          <span>{t('skin.coolSlate.noTrafficHint')}</span>
        </>
      )}
    </div>
  )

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
                {t('skin.common.active')} ({activeConnections.length})
              </button>
              <button
                type="button"
                className={`cs-seg-btn${tab === 'closed' ? ' cs-active' : ''}`}
                onClick={() => switchTab('closed')}
              >
                {t('connections.components.actions.closed')} (
                {closedConnections.length})
              </button>
            </div>
            <ProtoFilterButtons value={proto} onChange={setProto} />
            <SearchInput
              value={searchState.text}
              onChange={(text) => applySearch({ ...searchState, text })}
              placeholder={t('skin.coolSlate.searchConnections')}
            />
            <SkinSearchOptions
              searchState={searchState}
              onChange={applySearch}
              invalidRegex={invalidRegex}
            />
          </div>
          <div className="cs-toolbar-group">
            {isListLayout ? (
              <select
                className="cs-set-select cs-list-sort"
                value={listOrder}
                onChange={(event) =>
                  setListOrder(event.target.value as ListOrderKey)
                }
              >
                {LIST_ORDER_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t(LIST_ORDER_LABEL_KEYS[key])}
                  </option>
                ))}
              </select>
            ) : null}
            <button
              type="button"
              className="cs-ghost-btn cs-icon-only"
              title={
                isListLayout
                  ? t('shared.actions.tableView')
                  : t('shared.actions.listView')
              }
              aria-label={
                isListLayout
                  ? t('shared.actions.tableView')
                  : t('shared.actions.listView')
              }
              onClick={() =>
                setSetting((current) => ({
                  ...current,
                  layout: current.layout === 'table' ? 'list' : 'table',
                }))
              }
            >
              <CsIcon
                name={isListLayout ? 'columns' : 'logs'}
                size={13}
                strokeWidth={1.9}
              />
            </button>
            {isListLayout ? null : (
              <button
                type="button"
                className="cs-ghost-btn"
                title={t('connections.components.columnManager.title')}
                onClick={() => setColumnsOpen(true)}
              >
                <CsIcon name="columns" size={13} strokeWidth={1.9} />
                {t('connections.components.columnManager.title')}
              </button>
            )}
            {isClosedTab ? (
              <button
                type="button"
                className="cs-ghost-btn cs-danger"
                disabled={closedConnections.length === 0}
                onClick={() => setConfirmAction('clear-closed')}
              >
                {t('skin.common.clearClosed')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`cs-ghost-btn${paused ? ' cs-active' : ''}`}
                  onClick={() => setPaused((value) => !value)}
                >
                  {paused
                    ? t('shared.actions.resume')
                    : t('shared.actions.pause')}
                </button>
                <button
                  type="button"
                  className="cs-ghost-btn cs-danger"
                  disabled={activeConnections.length === 0}
                  onClick={() => setConfirmAction('close-all')}
                >
                  {t('shared.actions.closeAll')}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="cs-panel cs-panel--fill">
          {sortedRows.length === 0 ? (
            emptyState
          ) : isListLayout ? (
            <VirtualList
              key={tab}
              count={sortedRows.length}
              estimateSize={56}
              getItemKey={(index) => sortedRows[index].id}
              renderItem={(index) => {
                const row = sortedRows[index]
                return (
                  <ConnectionCard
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
            <div className="cs-conn-hscroll">
              <div className="cs-conn-scroll" style={gridStyle}>
                <div className="cs-vhead cs-conn-cols">
                  {visibleColumns.map((column) => {
                    const active = sort?.id === column.id
                    const alignClass =
                      column.align === 'right' ? ' cs-align-right' : ''
                    return (
                      <div className="cs-conn-head" key={column.id}>
                        {column.sortable ? (
                          <button
                            type="button"
                            className={`cs-conn-sort${alignClass}${active ? ' cs-active' : ''}`}
                            title={column.label}
                            onClick={() => toggleSort(column.id)}
                          >
                            <span className="cs-conn-sort-label">
                              {column.label}
                            </span>
                            <span className="cs-conn-sort-arrow">
                              {active ? (sort.desc ? '↓' : '↑') : ''}
                            </span>
                          </button>
                        ) : (
                          <span className={alignClass}>{column.label}</span>
                        )}
                        <span
                          className="cs-col-resize"
                          role="separator"
                          tabIndex={0}
                          aria-orientation="vertical"
                          aria-label={column.label}
                          onPointerDown={(event) =>
                            startColumnResize(event, column)
                          }
                          onKeyDown={(event) => {
                            if (
                              event.key !== 'ArrowLeft' &&
                              event.key !== 'ArrowRight'
                            ) {
                              return
                            }
                            event.preventDefault()
                            const delta = event.key === 'ArrowRight' ? 10 : -10
                            const baseWidth =
                              event.currentTarget.parentElement?.getBoundingClientRect()
                                .width ?? column.effectiveWidth
                            setColumnWidth(column.id, baseWidth + delta)
                          }}
                        />
                      </div>
                    )
                  })}
                  <span />
                </div>
                <VirtualList
                  count={sortedRows.length}
                  estimateSize={34}
                  fixedSize
                  getItemKey={(index) => sortedRows[index].id}
                  renderItem={(index) => {
                    const row = sortedRows[index]
                    return (
                      <ConnectionRow
                        connection={row}
                        closed={isClosedTab}
                        selected={selected?.id === row.id}
                        visibleColumns={visibleColumns}
                        closeTitle={closeTitle}
                        onSelect={setSelectedId}
                        onClose={onCloseOne}
                      />
                    )
                  }}
                  style={{ flex: 1, minHeight: 0 }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="cs-panel cs-conn-inspector">
          <div className="cs-panel-header cs-bordered">
            <span className="cs-panel-title">
              {t('skin.common.connInspectorTitle')}
            </span>
            <span className="cs-panel-meta cs-mono">
              {selected ? getConnectionTypeLabel(selected) : '--'}
            </span>
          </div>
          {selected ? (
            <>
              <div className="cs-inspector-grid">
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {t('skin.coolSlate.sourceToDestination')}
                  </span>
                  <span className="cs-insp-val" title={selectedSource}>
                    {selectedSource}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {t('skin.coolSlate.destinationIpPort')}
                  </span>
                  <span className="cs-insp-val" title={selectedDestination}>
                    {selectedDestination}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {t('skin.coolSlate.startedDuration')}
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
                    {t('skin.coolSlate.matchedRule')}
                  </span>
                  <span className="cs-insp-val" title={selectedRule}>
                    {selectedRule}
                  </span>
                </div>
                <div className="cs-insp-item">
                  <span className="cs-insp-label">
                    {t('skin.common.colChain')}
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
                    {t('skin.coolSlate.processTraffic')}
                  </span>
                  <span className="cs-insp-val">
                    {selectedProcess || '--'} ·{' '}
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
                          t('skin.coolSlate.hostCopied'),
                          1500,
                        ),
                      )
                      .catch((error: unknown) => showNotice.error(error))
                  }}
                >
                  <CsIcon name="file" size={12} />
                  {t('skin.coolSlate.copyHost')}
                </button>
                {isClosedTab ? null : (
                  <button
                    type="button"
                    className="cs-ghost-btn cs-danger"
                    onClick={() => onCloseOne(selected.id)}
                  >
                    {t('connections.components.actions.closeConnection')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {t('skin.coolSlate.noConnectionSelected')}
              </span>
              <span>{t('skin.coolSlate.pickConnectionHint')}</span>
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
      <SkinConnectionColumnsModal
        Modal={CsModal}
        open={columnsOpen}
        columns={columns}
        onToggle={toggleVisibility}
        onOrderChange={setOrder}
        onReset={reset}
        onClose={() => setColumnsOpen(false)}
      />
      <CsModal
        open={confirmAction !== null}
        size={420}
        title={
          confirmAction === 'close-all'
            ? t('skin.common.closeAllConfirm', { n: activeConnections.length })
            : t('skin.common.clearClosedConfirm', {
                n: closedConnections.length,
              })
        }
        onClose={() => {
          if (!confirmPending) setConfirmAction(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={confirmPending}
              onClick={() => setConfirmAction(null)}
            >
              {t('shared.actions.cancel')}
            </button>
            <button
              type="button"
              className="cs-tiny-btn cs-danger"
              disabled={confirmPending}
              onClick={() => {
                void runConfirmAction()
              }}
            >
              {confirmPending
                ? t('skin.coolSlate.working')
                : confirmAction === 'close-all'
                  ? t('shared.actions.closeAll')
                  : t('shared.actions.clear')}
            </button>
          </>
        }
      >
        <p>
          {confirmAction === 'close-all'
            ? activeConnections.length === 1
              ? t('skin.common.closeAllDescOne')
              : t('skin.common.closeAllDesc', { n: activeConnections.length })
            : closedConnections.length === 1
              ? t('skin.common.clearClosedDescOne')
              : t('skin.common.clearClosedDesc', {
                  n: closedConnections.length,
                })}
        </p>
      </CsModal>
    </>
  )
}
