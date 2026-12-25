import { useVirtualizer } from '@tanstack/react-virtual'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import type { SearchState } from '@/components/base'
import { useClashLog } from '@/hooks/use-clash-log'
import { useLogData } from '@/hooks/use-log-data'
import { usePageSearch } from '@/hooks/use-page-search'
import { openLogsDir } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import { logLevelLabel } from '@/skins/shared/labels'
import { highlightSearchMatches } from '@/skins/shared/search-highlight'
import { SkinSearchOptions } from '@/skins/shared/skin-search-options'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import { buildRegex, compileStringMatcher } from '@/utils/search-matcher'

import { useWpText } from './i18n'
import { EmptyState, Icon, Modal, PageHeader } from './primitives'

const LEVEL_TAG: Record<string, string> = {
  debug: 'tag tag-purple',
  info: 'tag tag-green',
  warning: 'tag tag-amber',
  error: 'tag tag-red',
}

const SOURCE_PATTERN = /^\[([^\]]+)\]/

const logSource = (payload: string, fallback: string) =>
  SOURCE_PATTERN.exec(payload)?.[1] ?? fallback

const logTime = (time?: string) =>
  time && time.length >= 8 ? time.slice(-8) : (time ?? '--')

const renderHighlighted = (payload: string, searchState: SearchState) => {
  let offset = 0
  return highlightSearchMatches(payload, searchState).map((segment) => {
    const key = `${offset}:${segment.match ? 'm' : 't'}`
    offset += segment.text.length
    return segment.match ? (
      <mark key={key} className="wp-search-mark">
        {segment.text}
      </mark>
    ) : (
      <span key={key}>{segment.text}</span>
    )
  })
}

const LEVEL_ATTR: Record<string, string> = {
  all: 'ALL',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARN',
  err: 'ERROR',
}

const LogFilterPill = memo(
  ({
    value,
    label,
    active,
    onSelect,
  }: {
    value: string
    label: string
    active: boolean
    onSelect: (value: string) => void
  }) => (
    <button
      type="button"
      className="log-chip"
      data-level={LEVEL_ATTR[value] ?? value.toUpperCase()}
      aria-pressed={active}
      onClick={() => onSelect(value)}
    >
      <span className="dot" style={{ background: 'currentColor' }} />
      {label}
    </button>
  ),
)

const LogRowItem = memo(
  ({
    item,
    expanded,
    detailNote,
    copyLabel,
    searchState,
    onToggleExpand,
    onCopyOne,
  }: {
    item: ILogItem
    expanded: boolean
    detailNote: string
    copyLabel: string
    searchState: SearchState
    onToggleExpand: (item: ILogItem) => void
    onCopyOne: (payload: string) => void
  }) => {
    const { t } = useTranslation()
    const levelLabel = logLevelLabel(item.type, t)
    const source = logSource(item.payload, item.type)

    return (
      <>
        <div className="log-line">
          <span className="log-time">
            {renderHighlighted(logTime(item.time), searchState)}
          </span>
          <span className="log-level-cell">
            <span className={LEVEL_TAG[item.type] ?? 'tag tag-neutral'}>
              {renderHighlighted(levelLabel, searchState)}
            </span>
          </span>
          <span className="log-source-cell">{source}</span>
          <span className="log-body">
            <button
              type="button"
              className="log-msg-btn"
              aria-expanded={expanded}
              onClick={() => onToggleExpand(item)}
            >
              {renderHighlighted(item.payload, searchState)}
            </button>
          </span>
        </div>
        {expanded ? (
          <div className="log-detail">
            <pre className="log-detail-pre">
              {`${item.time ?? ''}  [${levelLabel}]  ${item.payload}`}
            </pre>
            <div className="log-detail-foot">
              <span className="foot-note">{detailNote}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onCopyOne(item.payload)}
              >
                {copyLabel}
              </button>
            </div>
          </div>
        ) : null}
      </>
    )
  },
)

export const Logs = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const pageVisible = useSkinPageVisible()
  const [clashLog, setClashLog] = useClashLog()
  const { response, clearLogs } = useLogData({ enabled: pageVisible })
  const logData = useMemo(() => response.data ?? [], [response.data])
  const { searchState, match, onSearch } = usePageSearch('logs')
  const [query, setQuery] = useState(searchState.text)
  const deferredMatch = useDeferredValue(match)
  const [expandedLog, setExpandedLog] = useState<ILogItem | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const isNearBottomRef = useRef(true)

  const levelFilter = clashLog.logFilter ?? 'all'
  const logOrder = clashLog.logOrder ?? 'asc'
  const logEnabled = clashLog.enable
  const isDescending = logOrder === 'desc'

  const updateSearch = useCallback(
    (next: SearchState) => {
      setQuery(next.text)
      onSearch(compileStringMatcher(next.text, next).matcher, next)
    },
    [onSearch],
  )

  const rows = useMemo(() => {
    const searching = searchState.text.trim() !== ''
    const filtered =
      levelFilter === 'all' && !searching
        ? logData
        : logData.filter((item) => {
            if (levelFilter !== 'all' && !item.type.includes(levelFilter)) {
              return false
            }
            if (!searching) return true
            return (
              deferredMatch(
                `${item.time || ''} ${item.type} ${item.payload}`,
              ) ||
              deferredMatch(item.payload) ||
              deferredMatch(item.type) ||
              deferredMatch(item.time ?? '') ||
              deferredMatch(logLevelLabel(item.type, t))
            )
          })
    return isDescending ? filtered.slice().reverse() : filtered
  }, [deferredMatch, isDescending, levelFilter, logData, searchState.text, t])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 31,
    overscan: 10,
  })
  const virtualRows = virtualizer.getVirtualItems()

  const latestRow = rows.length > 0 ? rows[rows.length - 1] : null

  // The buffer stops growing at MAX_LOG_NUM, so follow the latest entry too.
  useEffect(() => {
    if (isDescending || !latestRow || !isNearBottomRef.current) return
    virtualizer.scrollToIndex(rows.length - 1, { behavior: 'auto' })
  }, [isDescending, latestRow, rows.length, virtualizer])

  const exportText = useMemo(() => {
    if (!exportOpen) return ''
    return rows
      .map(
        (item) =>
          `${item.time ?? ''}  [${logLevelLabel(item.type, t)}]  ${item.payload}`,
      )
      .join('\n')
  }, [exportOpen, rows, t])

  const filtersActive = levelFilter !== 'all' || searchState.text.trim() !== ''
  const clearFilters = () => {
    setClashLog((previous) => ({ ...previous, logFilter: 'all' }))
    updateSearch({ ...searchState, text: '' })
  }
  const regexInvalid =
    searchState.useRegularExpression &&
    searchState.text.length > 0 &&
    !buildRegex(searchState.text, searchState.matchCase ? '' : 'i')

  const handleSelectLevel = useCallback(
    (value: string) => {
      setClashLog((previous) => ({
        ...previous,
        logFilter: value as LogFilter,
      }))
    },
    [setClashLog],
  )

  const handleToggleExpand = useCallback((item: ILogItem) => {
    setExpandedLog((prev) => (prev === item ? null : item))
  }, [])

  const handleCopyAll = async () => {
    try {
      await writeText(exportText)
      showNotice.success(text.logCopied, 2000)
    } catch (error) {
      showNotice.error(error)
    }
  }

  const handleCopyOne = useCallback(
    (payload: string) => {
      void writeText(payload)
        .then(() => showNotice.success(text.logCopied, 2000))
        .catch((error: unknown) => showNotice.error(error))
    },
    [text.logCopied],
  )

  const levelPills: Array<{ value: string; label: string }> = [
    { value: 'all', label: t('shared.filters.logLevels.all') },
    { value: 'debug', label: t('shared.filters.logLevels.debug') },
    { value: 'info', label: t('shared.filters.logLevels.info') },
    { value: 'warn', label: t('shared.filters.logLevels.warn') },
    { value: 'err', label: t('shared.filters.logLevels.error') },
  ]

  return (
    <div className="content page-content-fill" style={{ paddingTop: 22 }}>
      <PageHeader
        title={text.logsTitle}
        style={{ marginBlockEnd: 16 }}
        subtitle={text.logsSubtitle}
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void openLogsDir().catch(showNotice.error)}
            >
              <Icon name="folder" />
              {text.openLogDir}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setExportOpen(true)}
            >
              <Icon name="copy" />
              {text.exportPreview}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-danger-outline"
              onClick={() => setClearOpen(true)}
            >
              <Icon name="trash" />
              {text.clearLogs}
            </button>
          </>
        }
      />
      <div className="table-card">
        <div className="table-toolbar">
          <div className="input-icon-wrap log-search">
            <Icon name="search" />
            <input
              type="search"
              className="text-input text-input-sm"
              value={query}
              placeholder={text.logsSearchPlaceholder}
              aria-label={text.logsSearchPlaceholder}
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
          <fieldset
            aria-label={text.colLogLevel}
            style={{
              display: 'flex',
              gap: 5,
              flexWrap: 'wrap',
              border: 0,
              padding: 0,
              margin: 0,
            }}
          >
            {levelPills.map((pill) => (
              <LogFilterPill
                key={pill.value}
                value={pill.value}
                label={pill.label}
                active={levelFilter === pill.value}
                onSelect={handleSelectLevel}
              />
            ))}
          </fieldset>
          <div className="toolbar-spacer">
            <span
              className={`status-dot-label ${logEnabled ? 'text-muted' : 'text-amber'}`}
            >
              <span
                className={`dot ${logEnabled ? 'dot-green' : 'dot-amber'}`}
              />
              {logEnabled ? text.logLive : text.logPaused}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minInlineSize: 80 }}
              aria-pressed={!logEnabled}
              onClick={() =>
                setClashLog((previous) => ({
                  ...previous,
                  enable: !previous.enable,
                }))
              }
            >
              <Icon name={logEnabled ? 'pause' : 'play'} />
              {logEnabled ? text.logPause : text.logResume}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              title={isDescending ? text.logOrderDesc : text.logOrderAsc}
              onClick={() =>
                setClashLog((previous) => ({
                  ...previous,
                  logOrder: previous.logOrder === 'desc' ? 'asc' : 'desc',
                }))
              }
            >
              <Icon name="sort" />
              {isDescending ? text.logOrderDesc : text.logOrderAsc}
            </button>
          </div>
        </div>

        <div className="log-head" aria-hidden="true">
          <span className="log-time">{text.colLogTime}</span>
          <span className="log-level-cell">{text.colLogLevel}</span>
          <span className="log-source-cell">{text.colLogSource}</span>
          <span className="log-body">{text.colLogMessage}</span>
        </div>

        <div
          style={{
            position: 'relative',
            flex: 1,
            minBlockSize: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            className="table-wrap"
            ref={scrollRef}
            onScroll={(event) => {
              const element = event.currentTarget
              isNearBottomRef.current =
                element.scrollHeight -
                  element.scrollTop -
                  element.clientHeight <=
                20
            }}
          >
            <div
              style={{
                blockSize: virtualizer.getTotalSize(),
                position: 'relative',
                inlineSize: '100%',
              }}
            >
              {virtualRows.map((virtualRow) => {
                const item = rows[virtualRow.index]
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                    className="log-row"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <LogRowItem
                      item={item}
                      expanded={expandedLog === item}
                      detailNote={text.logDetailNote}
                      copyLabel={text.copyThisLog}
                      searchState={searchState}
                      onToggleExpand={handleToggleExpand}
                      onCopyOne={handleCopyOne}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="overlay-empty">
              {logData.length === 0 ? (
                <EmptyState
                  icon="terminal"
                  title={text.logsEmpty}
                  desc={text.logsEmptyDesc}
                  action={
                    logEnabled ? undefined : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          setClashLog((previous) => ({
                            ...previous,
                            enable: true,
                          }))
                        }
                      >
                        {text.logResume}
                      </button>
                    )
                  }
                />
              ) : (
                <EmptyState
                  icon="search"
                  title={text.noLogMatch}
                  desc={text.noLogMatchDesc}
                  action={
                    filtersActive ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={clearFilters}
                      >
                        {text.clearLogFilters}
                      </button>
                    ) : undefined
                  }
                />
              )}
            </div>
          ) : null}
        </div>
      </div>

      <Modal
        open={clearOpen}
        title={text.clearLogsDialogTitle}
        description={text.clearLogsDialogDesc}
        size={420}
        onClose={() => setClearOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setClearOpen(false)}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                clearLogs()
                setExpandedLog(null)
                setClearOpen(false)
              }}
            >
              {text.clearLogsConfirm}
            </button>
          </>
        }
      />

      <Modal
        open={exportOpen}
        title={text.exportLogsTitle}
        description={text.exportLogsDesc}
        size={600}
        onClose={() => setExportOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setExportOpen(false)}
            >
              {text.close}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleCopyAll()}
            >
              <Icon name="copy" />
              {text.copyAllLogs}
            </button>
          </>
        }
      >
        <textarea
          className="code-area"
          style={{ minBlockSize: 320 }}
          readOnly
          value={exportText}
          aria-label={text.exportLogsTitle}
        />
      </Modal>
    </div>
  )
}
