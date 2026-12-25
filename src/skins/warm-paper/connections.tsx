import { useVirtualizer } from '@tanstack/react-virtual'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import dayjs from 'dayjs'
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { closeAllConnections, closeConnection } from 'tauri-plugin-mihomo-api'

import type { SearchState } from '@/components/base'
import { RelativeTime } from '@/components/connection/connection-relative-time'
import {
  formatConnectionChains,
  getConnectionDestination,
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
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import {
  classifyConnectionOutbound,
  connectionHost,
  parseTimestampMs,
} from '@/skins/shared/connection-summary'
import { formatBytes, formatSpeed } from '@/skins/shared/format'
import { SkinConnectionColumnsModal } from '@/skins/shared/skin-connection-columns-modal'
import {
  SkinConnectionRule,
  SkinConnectionRuleButton,
} from '@/skins/shared/skin-connection-rule'
import { SkinSearchOptions } from '@/skins/shared/skin-search-options'
import {
  useConnectionColumns,
  type SkinConnectionColumn,
  type SkinConnectionColumnItem,
} from '@/skins/shared/use-connection-columns'
import { useSecondClock } from '@/skins/shared/use-second-clock'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import type { TranslationKey } from '@/types/generated/i18n-keys'
import { buildRegex, compileStringMatcher } from '@/utils/search-matcher'

import { useWpText } from './i18n'
import { EmptyState, Icon, Modal, PageHeader, Segmented } from './primitives'

const ROW_HEIGHT = 36
const LIST_ROW_HEIGHT = 52
const INSPECTOR_COLUMN_WIDTH = 24
const COLUMN_STORAGE_KEY = 'wp-connections-columns'

type SortDir = 'asc' | 'desc'
type ListOrderKey = 'default' | 'uploadSpeed' | 'downloadSpeed'
type ProtoFilter = 'all' | 'tcp' | 'udp'
type PolicyFilter = 'all' | 'proxy' | 'direct'
type ConnTab = 'active' | 'closed'

type WpColumnId =
  | 'host'
  | 'chains'
  | 'network'
  | 'upload'
  | 'download'
  | 'dlSpeed'
  | 'ulSpeed'
  | 'duration'
  | 'time'
  | 'status'
  | 'rule'
  | 'process'
  | 'source'
  | 'destination'
  | 'type'

interface WpColumnSpec {
  id: WpColumnId
  label?: string
  labelKey?: TranslationKey
  width: number
  minWidth: number
  defaultVisible: boolean
  align?: 'left' | 'right'
  sortable?: boolean
}

interface DurationUnits {
  minutes: string
  seconds: string
}

const buildColumns = (
  text: ReturnType<typeof useWpText>,
  t: (key: TranslationKey) => string,
): WpColumnSpec[] => [
  {
    id: 'host',
    label: t('connections.components.fields.host'),
    width: 116,
    minWidth: 80,
    defaultVisible: true,
    sortable: true,
  },
  {
    id: 'chains',
    label: text.colChain,
    width: 112,
    minWidth: 76,
    defaultVisible: true,
    sortable: true,
  },
  {
    id: 'network',
    label: text.colNet,
    width: 42,
    minWidth: 40,
    defaultVisible: true,
  },
  {
    id: 'upload',
    label: text.colUp,
    width: 64,
    minWidth: 52,
    defaultVisible: true,
    align: 'right',
    sortable: true,
  },
  {
    id: 'download',
    label: text.colDown,
    width: 64,
    minWidth: 52,
    defaultVisible: true,
    align: 'right',
    sortable: true,
  },
  {
    id: 'dlSpeed',
    label: t('connections.components.fields.dlSpeed'),
    width: 70,
    minWidth: 56,
    defaultVisible: false,
    align: 'right',
    sortable: true,
  },
  {
    id: 'ulSpeed',
    label: t('connections.components.fields.ulSpeed'),
    width: 70,
    minWidth: 56,
    defaultVisible: false,
    align: 'right',
    sortable: true,
  },
  {
    id: 'duration',
    label: text.colDuration,
    width: 86,
    minWidth: 56,
    defaultVisible: true,
    sortable: true,
  },
  {
    id: 'time',
    labelKey: 'connections.components.fields.time',
    width: 110,
    minWidth: 80,
    defaultVisible: false,
    sortable: true,
  },
  {
    id: 'status',
    label: text.colStatus,
    width: 58,
    minWidth: 50,
    defaultVisible: true,
  },
  {
    id: 'rule',
    label: t('connections.components.fields.rule'),
    width: 140,
    minWidth: 80,
    defaultVisible: false,
    sortable: true,
  },
  {
    id: 'process',
    label: t('connections.components.fields.process'),
    width: 120,
    minWidth: 76,
    defaultVisible: false,
    sortable: true,
  },
  {
    id: 'source',
    label: t('connections.components.fields.source'),
    width: 110,
    minWidth: 80,
    defaultVisible: false,
    sortable: true,
  },
  {
    id: 'destination',
    label: t('connections.components.fields.destination'),
    width: 120,
    minWidth: 80,
    defaultVisible: false,
    sortable: true,
  },
  {
    id: 'type',
    label: t('connections.components.fields.type'),
    width: 58,
    minWidth: 44,
    defaultVisible: false,
    sortable: true,
  },
]

const durationText = (
  startIso: string,
  now: number,
  units: DurationUnits,
  showElapsed: boolean,
) => {
  if (!showElapsed) return '--'
  const start = parseTimestampMs(startIso)
  if (!start) return '--'
  const seconds = Math.max(Math.floor((now - start) / 1000), 0)
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes > 0) {
    return `${minutes}${units.minutes} ${rest}${units.seconds}`
  }
  return `${seconds}${units.seconds}`
}

const ElapsedDuration = memo(
  ({
    start,
    active,
    units,
  }: {
    start: string
    active: boolean
    units: DurationUnits
  }) => {
    const pageVisible = useSkinPageVisible()
    const now = useSecondClock(active && pageVisible)
    return <>{durationText(start, now, units, active)}</>
  },
)

const StartTimeCell = memo(({ start }: { start: string }) => {
  const startMs = parseTimestampMs(start)
  if (!startMs) return <>--</>
  return (
    <span title={dayjs(startMs).format('YYYY-MM-DD HH:mm:ss')}>
      <RelativeTime start={start} />
    </span>
  )
})

const compareText = (left: string, right: string) =>
  left.localeCompare(right, undefined, { numeric: true })

interface CellContext {
  isClosedTab: boolean
  units: DurationUnits
  statusLabel: string
  onSelect: (id: string) => void
}

const HostCell = ({
  connection,
  onSelect,
}: {
  connection: IConnectionsItem
  onSelect: (id: string) => void
}) => (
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
      onSelect(connection.id)
    }}
  >
    {connectionHost(connection) || '--'}
  </button>
)

const ConnectionCell = ({
  columnId,
  connection,
  context,
}: {
  columnId: WpColumnId
  connection: IConnectionsItem
  context: CellContext
}) => {
  const { isClosedTab, units, statusLabel, onSelect } = context
  const muted = { color: 'var(--text-label)' }
  const rate = (value: number | undefined) =>
    isClosedTab ? '--' : formatSpeed(value ?? 0)

  const content: ReactNode = (() => {
    switch (columnId) {
      case 'host':
        return <HostCell connection={connection} onSelect={onSelect} />
      case 'chains':
        return formatConnectionChains(connection.chains ?? []) || '--'
      case 'network': {
        const isUdp =
          (connection.metadata.network ?? '').toLowerCase() === 'udp'
        return (
          <span className={isUdp ? 'tag tag-cyan' : 'tag tag-neutral'}>
            {isUdp ? 'UDP' : 'TCP'}
          </span>
        )
      }
      case 'upload':
        return formatBytes(connection.upload ?? 0)
      case 'download':
        return formatBytes(connection.download ?? 0)
      case 'dlSpeed':
        return rate(connection.curDownload)
      case 'ulSpeed':
        return rate(connection.curUpload)
      case 'duration':
        return (
          <ElapsedDuration
            start={connection.start}
            active={!isClosedTab}
            units={units}
          />
        )
      case 'time':
        return <StartTimeCell start={connection.start} />
      case 'status':
        return (
          <span
            className={`status-dot-label ${isClosedTab ? 'text-muted' : 'text-green'}`}
          >
            <span className={`dot ${isClosedTab ? 'dot-gray' : 'dot-green'}`} />
            {statusLabel}
          </span>
        )
      case 'rule':
        return getConnectionRule(connection) || '--'
      case 'process':
        return getConnectionProcess(connection) || '--'
      case 'source':
        return getConnectionSource(connection) || '--'
      case 'destination':
        return getConnectionDestination(connection) || '--'
      case 'type':
        return getConnectionTypeLabel(connection) || '--'
    }
  })()

  if (columnId === 'host') {
    return <th scope="row">{content}</th>
  }

  const isNumeric =
    columnId === 'upload' ||
    columnId === 'download' ||
    columnId === 'dlSpeed' ||
    columnId === 'ulSpeed' ||
    columnId === 'duration' ||
    columnId === 'time'
  const isEmphasized = columnId === 'download'
  const isMuted = columnId === 'chains' || columnId === 'rule'

  return (
    <td
      className={isNumeric ? 'num' : undefined}
      style={{
        ...(isMuted ? muted : null),
        ...(isEmphasized ? { fontWeight: 500 } : null),
      }}
    >
      {content}
    </td>
  )
}

const ConnectionTableRow = memo(
  ({
    connection,
    columns,
    isSelected,
    isClosedTab,
    units,
    statusLabel,
    onSelect,
  }: {
    connection: IConnectionsItem
    columns: readonly SkinConnectionColumnItem[]
    isSelected: boolean
    isClosedTab: boolean
    units: DurationUnits
    statusLabel: string
    onSelect: (id: string) => void
  }) => {
    const context: CellContext = {
      isClosedTab,
      units,
      statusLabel,
      onSelect,
    }
    return (
      <tr
        className={isSelected ? 'is-selected' : undefined}
        onClick={() => onSelect(connection.id)}
      >
        {columns.map((column) => (
          <ConnectionCell
            key={column.id}
            columnId={column.id as WpColumnId}
            connection={connection}
            context={context}
          />
        ))}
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
  },
)

const ConnectionListItem = memo(
  ({
    connection,
    isSelected,
    isClosedTab,
    units,
    statusLabel,
    onSelect,
  }: {
    connection: IConnectionsItem
    isSelected: boolean
    isClosedTab: boolean
    units: DurationUnits
    statusLabel: string
    onSelect: (id: string) => void
  }) => {
    const text = useWpText()
    const isUdp = (connection.metadata.network ?? '').toLowerCase() === 'udp'
    const chains = formatConnectionChains(connection.chains ?? [])
    const process = getConnectionProcess(connection)
    const rule = getConnectionRule(connection)
    const detail = [chains, process, rule].filter(Boolean).join(' · ')

    return (
      <button
        type="button"
        className={`conn-list-item${isSelected ? ' is-selected' : ''}`}
        onClick={() => onSelect(connection.id)}
      >
        <span className="conn-list-main">
          <span className="conn-list-head">
            <span className="conn-list-host">
              {connectionHost(connection) || '--'}
            </span>
            <span className={isUdp ? 'tag tag-cyan' : 'tag tag-neutral'}>
              {isUdp ? 'UDP' : 'TCP'}
            </span>
            <span
              className={`status-dot-label ${isClosedTab ? 'text-muted' : 'text-green'}`}
            >
              <span
                className={`dot ${isClosedTab ? 'dot-gray' : 'dot-green'}`}
              />
              {statusLabel}
            </span>
          </span>
          <span className="conn-list-detail">{detail || '--'}</span>
        </span>
        <span className="conn-list-side">
          <span className="conn-list-traffic">
            {`${text.colUp} ${formatBytes(connection.upload ?? 0)} · ${text.colDown} ${formatBytes(connection.download ?? 0)}`}
          </span>
          <span className="conn-list-meta">
            <ElapsedDuration
              start={connection.start}
              active={!isClosedTab}
              units={units}
            />
            <Icon name="chevron-right" />
          </span>
        </span>
      </button>
    )
  },
)

export const Connections = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const [ruleTarget, setRuleTarget] = useState<ConnectionRuleTarget | null>(
    null,
  )
  const pageVisible = useSkinPageVisible()
  const [paused, setPaused] = useState(false)
  const [tab, setTab] = useState<ConnTab>('active')
  const [proto, setProto] = useState<ProtoFilter>('all')
  const [policy, setPolicy] = useState<PolicyFilter>('all')
  const { searchState, match, onSearch } = usePageSearch('connections')
  const [query, setQuery] = useState(searchState.text)
  const deferredMatch = useDeferredValue(match)
  const [sortKey, setSortKey] = useState<WpColumnId>('duration')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [listOrder, setListOrder] = useState<ListOrderKey>('default')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [closeAllOpen, setCloseAllOpen] = useState(false)
  const [closingAll, setClosingAll] = useState(false)
  const [clearClosedOpen, setClearClosedOpen] = useState(false)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [resizing, setResizing] = useState<{
    id: WpColumnId
    width: number
  } | null>(null)
  const resizeCleanupRef = useRef<(() => void) | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [setting, setSetting] = useConnectionSetting()
  const isTableLayout = setting.layout === 'table'

  const {
    response: { data: connectionData },
    clearClosedConnections,
  } = useConnectionData({ enabled: pageVisible && !paused })

  const specs = useMemo(() => buildColumns(text, t), [text, t])
  const allColumns = useMemo<readonly SkinConnectionColumn[]>(
    () =>
      specs.map(
        ({
          id,
          label,
          labelKey,
          defaultVisible,
          width,
          minWidth,
          align,
          sortable,
        }) => ({
          id,
          label,
          labelKey,
          defaultVisible,
          width,
          minWidth,
          align,
          sortable,
        }),
      ),
    [specs],
  )
  const {
    columns,
    visibleColumns,
    toggleVisibility,
    setOrder,
    setColumnWidth,
    reset: resetColumns,
  } = useConnectionColumns({
    storageKey: COLUMN_STORAGE_KEY,
    allColumns,
  })

  useEffect(
    () => () => {
      resizeCleanupRef.current?.()
    },
    [],
  )

  const activeList = useMemo(
    () => connectionData?.activeConnections ?? [],
    [connectionData],
  )
  const closedList = useMemo(
    () => connectionData?.closedConnections ?? [],
    [connectionData],
  )
  const source = tab === 'active' ? activeList : closedList

  const updateSearch = useCallback(
    (next: SearchState) => {
      setQuery(next.text)
      setSelectedId(null)
      onSearch(compileStringMatcher(next.text, next).matcher, next)
    },
    [onSearch],
  )

  const rows = useMemo(() => {
    const filtered = source.filter((connection) => {
      const network = (connection.metadata.network ?? '').toLowerCase()
      if (proto !== 'all' && network !== proto) return false
      if (
        policy !== 'all' &&
        classifyConnectionOutbound(connection.chains ?? []) !== policy
      ) {
        return false
      }
      return (
        deferredMatch(connection.metadata.host || '') ||
        deferredMatch(connection.metadata.destinationIP || '') ||
        deferredMatch(getConnectionProcess(connection)) ||
        (connection.chains ?? []).some(deferredMatch) ||
        deferredMatch(getConnectionRule(connection)) ||
        deferredMatch(getConnectionSource(connection)) ||
        deferredMatch(getConnectionDestination(connection))
      )
    })

    if (!isTableLayout) {
      const byOrder = (left: IConnectionsItem, right: IConnectionsItem) => {
        if (listOrder === 'uploadSpeed') {
          return (right.curUpload ?? 0) - (left.curUpload ?? 0)
        }
        if (listOrder === 'downloadSpeed') {
          return (right.curDownload ?? 0) - (left.curDownload ?? 0)
        }
        return getConnectionStartTime(right) - getConnectionStartTime(left)
      }
      return filtered.sort(byOrder)
    }

    const direction = sortDir === 'asc' ? 1 : -1
    const compare = (
      left: IConnectionsItem,
      right: IConnectionsItem,
    ): number => {
      switch (sortKey) {
        case 'host':
          return compareText(connectionHost(left), connectionHost(right))
        case 'chains':
          return compareText(
            formatConnectionChains(left.chains ?? []),
            formatConnectionChains(right.chains ?? []),
          )
        case 'upload':
          return (left.upload ?? 0) - (right.upload ?? 0)
        case 'download':
          return (left.download ?? 0) - (right.download ?? 0)
        case 'dlSpeed':
          return (left.curDownload ?? 0) - (right.curDownload ?? 0)
        case 'ulSpeed':
          return (left.curUpload ?? 0) - (right.curUpload ?? 0)
        case 'rule':
          return compareText(getConnectionRule(left), getConnectionRule(right))
        case 'process':
          return compareText(
            getConnectionProcess(left),
            getConnectionProcess(right),
          )
        case 'source':
          return compareText(
            getConnectionSource(left),
            getConnectionSource(right),
          )
        case 'destination':
          return compareText(
            getConnectionDestination(left),
            getConnectionDestination(right),
          )
        case 'type':
          return compareText(
            getConnectionTypeLabel(left),
            getConnectionTypeLabel(right),
          )
        case 'time':
          return getConnectionStartTime(left) - getConnectionStartTime(right)
        case 'duration': {
          const leftStart = getConnectionStartTime(left)
          const rightStart = getConnectionStartTime(right)
          return tab === 'closed'
            ? leftStart - rightStart
            : rightStart - leftStart
        }
        case 'network':
        case 'status':
          return 0
      }
    }
    return filtered.sort((left, right) => compare(left, right) * direction)
  }, [
    deferredMatch,
    isTableLayout,
    listOrder,
    policy,
    proto,
    sortDir,
    sortKey,
    source,
    tab,
  ])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (isTableLayout ? ROW_HEIGHT : LIST_ROW_HEIGHT),
    overscan: 10,
  })
  useEffect(() => {
    virtualizer.measure()
  }, [isTableLayout, virtualizer])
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

  const widthOf = (column: SkinConnectionColumnItem) =>
    resizing?.id === column.id ? resizing.width : column.effectiveWidth
  const tableMinWidth =
    visibleColumns.reduce((total, column) => total + widthOf(column), 0) +
    INSPECTOR_COLUMN_WIDTH

  const toggleSort = (key: WpColumnId) => {
    if (key === sortKey) {
      setSortDir((previous) => (previous === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortKey(key)
    setSortDir(
      key === 'host' || key === 'chains' || key === 'process' ? 'asc' : 'desc',
    )
  }

  const sortState = (key: WpColumnId) =>
    key === sortKey
      ? sortDir === 'asc'
        ? 'ascending'
        : 'descending'
      : undefined

  const startResize = useCallback(
    (id: WpColumnId, startWidth: number, minWidth: number, clientX: number) => {
      resizeCleanupRef.current?.()
      let latest = startWidth
      let dirty = false
      let raf: number | null = null
      const onMove = (event: PointerEvent) => {
        const next = Math.max(
          minWidth,
          Math.round(startWidth + event.clientX - clientX),
        )
        if (next === latest) return
        latest = next
        dirty = true
        if (raf === null) {
          raf = window.requestAnimationFrame(() => {
            raf = null
            setResizing({ id, width: latest })
          })
        }
      }
      const finish = () => {
        if (raf !== null) {
          window.cancelAnimationFrame(raf)
          raf = null
        }
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', finish)
        window.removeEventListener('pointercancel', finish)
        resizeCleanupRef.current = null
        setResizing(null)
        if (dirty) setColumnWidth(id, latest)
      }
      resizeCleanupRef.current = finish
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', finish)
      window.addEventListener('pointercancel', finish)
    },
    [setColumnWidth],
  )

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

  const handleClearClosed = () => {
    clearClosedConnections()
    setSelectedId(null)
    setClearClosedOpen(false)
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

  const filtered =
    proto !== 'all' || policy !== 'all' || searchState.text.trim() !== ''
  const clearFilters = () => {
    setProto('all')
    setPolicy('all')
    setSelectedId(null)
    updateSearch({ ...searchState, text: '' })
  }

  const headerCell = (column: SkinConnectionColumnItem) => {
    const key = column.id as WpColumnId
    const width = widthOf(column)
    const minWidth = column.minWidth ?? 60
    const handle = (
      <span
        className="col-resize-handle"
        aria-hidden="true"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event: ReactPointerEvent<HTMLSpanElement>) => {
          event.preventDefault()
          event.stopPropagation()
          startResize(key, width, minWidth, event.clientX)
        }}
      />
    )
    if (column.sortable) {
      const numeric = column.align === 'right'
      return (
        <th scope="col" key={column.id} aria-sort={sortState(key)}>
          <button
            type="button"
            className="th-sort"
            style={numeric ? { justifyContent: 'flex-end' } : undefined}
            onClick={() => toggleSort(key)}
          >
            {column.label}
            <Icon name="sort" className="sort-icon" />
          </button>
          {handle}
        </th>
      )
    }
    return (
      <th scope="col" key={column.id}>
        {column.label}
        {handle}
      </th>
    )
  }

  const rowStatusLabel = selectedClosed ? text.statusClosed : text.statusActive
  const units: DurationUnits = useMemo(
    () => ({ minutes: text.minuteShort, seconds: text.secondsUnit }),
    [text.minuteShort, text.secondsUnit],
  )
  const cellContext = useMemo(
    () => ({
      isClosedTab: selectedClosed,
      units,
      statusLabel: rowStatusLabel,
      onSelect: setSelectedId,
    }),
    [rowStatusLabel, selectedClosed, units],
  )
  const regexInvalid =
    searchState.useRegularExpression &&
    searchState.text.length > 0 &&
    !buildRegex(searchState.text, searchState.matchCase ? '' : 'i')
  const listOrderLabel =
    listOrder === 'uploadSpeed'
      ? t('connections.components.order.uploadSpeed')
      : listOrder === 'downloadSpeed'
        ? t('connections.components.order.downloadSpeed')
        : t('connections.components.order.default')

  return (
    <div className="content page-content-fill" style={{ paddingTop: 22 }}>
      <PageHeader
        title={text.connectionsTitle}
        style={{ marginBlockEnd: 16 }}
        subtitle={
          <>
            <span>{text.connectionsSubtitle}</span>
            <span className="sub-sep" aria-hidden="true" />
            <span>
              {t('shared.labels.downloaded')}{' '}
              {formatBytes(connectionData?.downloadTotal ?? 0)}
            </span>
            <span className="sub-sep" aria-hidden="true" />
            <span>
              {t('shared.labels.uploaded')}{' '}
              {formatBytes(connectionData?.uploadTotal ?? 0)}
            </span>
          </>
        }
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
            {tab === 'closed' ? (
              <button
                type="button"
                className="btn btn-secondary btn-danger-outline"
                disabled={closedList.length === 0}
                onClick={() => setClearClosedOpen(true)}
              >
                <Icon name="trash" />
                {text.clearClosed}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-danger-outline"
                onClick={() => setCloseAllOpen(true)}
              >
                {text.closeAll}
              </button>
            )}
          </>
        }
      />
      <div className="table-card">
        <div className="table-toolbar">
          <div className="input-icon-wrap conn-search">
            <Icon name="search" />
            <input
              type="search"
              className="text-input text-input-sm"
              value={query}
              placeholder={text.connectionsSearchPlaceholder}
              aria-label={text.connectionsSearchPlaceholder}
              onChange={(event) =>
                updateSearch({ ...searchState, text: event.target.value })
              }
            />
          </div>
          <SkinSearchOptions
            searchState={searchState}
            onChange={updateSearch}
            invalidRegex={regexInvalid}
          />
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
          {isTableLayout ? null : (
            <select
              className="select-input select-input-sm"
              style={{ inlineSize: 132, blockSize: 28 }}
              aria-label={listOrderLabel}
              title={listOrderLabel}
              value={listOrder}
              onChange={(event) =>
                setListOrder(event.target.value as ListOrderKey)
              }
            >
              <option value="default">
                {t('connections.components.order.default')}
              </option>
              <option value="uploadSpeed">
                {t('connections.components.order.uploadSpeed')}
              </option>
              <option value="downloadSpeed">
                {t('connections.components.order.downloadSpeed')}
              </option>
            </select>
          )}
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
              className="icon-btn"
              title={
                isTableLayout
                  ? t('shared.actions.listView')
                  : t('shared.actions.tableView')
              }
              aria-label={
                isTableLayout
                  ? t('shared.actions.listView')
                  : t('shared.actions.tableView')
              }
              aria-pressed={!isTableLayout}
              onClick={() =>
                setSetting((previous) => ({
                  ...previous,
                  layout: previous.layout === 'table' ? 'list' : 'table',
                }))
              }
            >
              <Icon name={isTableLayout ? 'list' : 'grid'} />
            </button>
            {isTableLayout ? (
              <button
                type="button"
                className="icon-btn"
                title={t('connections.components.columnManager.title')}
                aria-label={t('connections.components.columnManager.title')}
                aria-haspopup="dialog"
                onClick={() => setColumnsOpen(true)}
              >
                <Icon name="sliders" />
              </button>
            ) : null}
            <button
              type="button"
              className="text-btn"
              disabled={!filtered}
              onClick={clearFilters}
            >
              {text.resetFilters}
            </button>
            <span className="count-text">
              {rows.length === 1
                ? t('skin.common.connectionsShownOne')
                : t('skin.common.connectionsShown', { n: rows.length })}
            </span>
          </div>
        </div>

        <div className={`conn-layout${selected ? '' : ' no-inspector'}`}>
          <div className="conn-left">
            <div className="table-wrap" ref={scrollRef}>
              {isTableLayout ? (
                <table
                  className="data-table conn-table"
                  style={{
                    tableLayout: 'fixed',
                    inlineSize: '100%',
                    minInlineSize: tableMinWidth,
                  }}
                >
                  <caption className="sr-only">
                    {text.connectionsSubtitle}
                  </caption>
                  <colgroup>
                    {visibleColumns.map((column) => (
                      <col key={column.id} style={{ width: widthOf(column) }} />
                    ))}
                    <col style={{ width: INSPECTOR_COLUMN_WIDTH }} />
                  </colgroup>
                  <thead>
                    <tr>
                      {visibleColumns.map(headerCell)}
                      <th scope="col" aria-label={text.connInspectorTitle} />
                    </tr>
                  </thead>
                  <tbody>
                    {paddingTop > 0 ? (
                      <tr>
                        <td
                          colSpan={visibleColumns.length + 1}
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
                      return (
                        <ConnectionTableRow
                          key={connection.id}
                          connection={connection}
                          columns={visibleColumns}
                          isSelected={connection.id === selectedId}
                          isClosedTab={cellContext.isClosedTab}
                          units={cellContext.units}
                          statusLabel={cellContext.statusLabel}
                          onSelect={cellContext.onSelect}
                        />
                      )
                    })}
                    {paddingBottom > 0 ? (
                      <tr>
                        <td
                          colSpan={visibleColumns.length + 1}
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
              ) : (
                <div
                  className="conn-list"
                  style={{
                    blockSize: virtualizer.getTotalSize(),
                    position: 'relative',
                  }}
                >
                  {virtualRows.map((virtualRow) => {
                    const connection = rows[virtualRow.index]
                    return (
                      <div
                        key={virtualRow.key}
                        className="conn-list-slot"
                        style={{
                          transform: `translateY(${virtualRow.start}px)`,
                        }}
                      >
                        <ConnectionListItem
                          connection={connection}
                          isSelected={connection.id === selectedId}
                          isClosedTab={cellContext.isClosedTab}
                          units={cellContext.units}
                          statusLabel={cellContext.statusLabel}
                          onSelect={cellContext.onSelect}
                        />
                      </div>
                    )
                  })}
                </div>
              )}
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
                  <dd>
                    <ElapsedDuration
                      start={selected.start}
                      active={!selectedClosed}
                      units={units}
                    />
                  </dd>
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
          activeList.length === 1
            ? t('skin.common.closeAllDescOne')
            : t('skin.common.closeAllDesc', { n: activeList.length })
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

      <Modal
        open={clearClosedOpen}
        title={text.clearClosedDialogTitle}
        description={
          closedList.length === 1
            ? t('skin.common.clearClosedDescOne')
            : t('skin.common.clearClosedDesc', { n: closedList.length })
        }
        size={440}
        onClose={() => setClearClosedOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setClearClosedOpen(false)}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleClearClosed}
            >
              {text.clearClosedConfirm}
            </button>
          </>
        }
      />
      <SkinConnectionColumnsModal
        Modal={Modal}
        open={columnsOpen}
        columns={columns}
        onToggle={toggleVisibility}
        onOrderChange={setOrder}
        onReset={resetColumns}
        onClose={() => setColumnsOpen(false)}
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
