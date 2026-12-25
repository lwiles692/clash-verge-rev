import { useVirtualizer } from '@tanstack/react-virtual'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { useMemo, useRef, useState } from 'react'

import { useClashLog } from '@/hooks/use-clash-log'
import { useLogData } from '@/hooks/use-log-data'
import { useVisibility } from '@/hooks/use-visibility'
import { openLogsDir } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import { LOG_LEVEL_ZH } from '@/skins/shared/labels'

import { useWpIsZh, useWpText } from './i18n'
import { EmptyState, Icon, Modal, PageHeader } from './primitives'

const LEVEL_TAG: Record<string, string> = {
  debug: 'tag tag-purple',
  info: 'tag tag-green',
  warning: 'tag tag-amber',
  error: 'tag tag-red',
}

const LEVEL_LABEL: Record<string, string> = {
  debug: 'DEBUG',
  info: 'INFO',
  warning: 'WARN',
  error: 'ERROR',
}

const SOURCE_PATTERN = /^\[([^\]]+)\]/

const logSource = (payload: string, type: string) =>
  SOURCE_PATTERN.exec(payload)?.[1] ?? type

const logTime = (time?: string) =>
  time && time.length >= 8 ? time.slice(-8) : (time ?? '--')

const LEVEL_ATTR: Record<string, string> = {
  all: 'ALL',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARN',
  err: 'ERROR',
}

const LogFilterPill = ({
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
)

export const Logs = () => {
  const text = useWpText()
  const zh = useWpIsZh()
  const pageVisible = useVisibility()
  const [clashLog, setClashLog] = useClashLog()
  const { response, clearLogs } = useLogData({ enabled: pageVisible })
  const logData = useMemo(() => response.data ?? [], [response.data])
  const [query, setQuery] = useState('')
  const [expandedLog, setExpandedLog] = useState<ILogItem | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const levelFilter = clashLog.logFilter ?? 'all'
  const logOrder = clashLog.logOrder ?? 'asc'
  const logEnabled = clashLog.enable
  const isDescending = logOrder === 'desc'

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const filtered = logData.filter((item) => {
      if (levelFilter !== 'all' && !item.type.includes(levelFilter)) {
        return false
      }
      if (!keyword) return true
      return `${item.time ?? ''} ${item.type} ${item.payload}`
        .toLowerCase()
        .includes(keyword)
    })
    return isDescending ? [...filtered].reverse() : filtered
  }, [isDescending, levelFilter, logData, query])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 31,
    overscan: 12,
  })
  const virtualRows = virtualizer.getVirtualItems()

  const exportText = useMemo(
    () =>
      rows
        .map(
          (item) =>
            `${item.time ?? ''}  [${LEVEL_LABEL[item.type] ?? item.type.toUpperCase()}]  ${item.payload}`,
        )
        .join('\n'),
    [rows],
  )

  const filtersActive = levelFilter !== 'all' || query.trim() !== ''
  const clearFilters = () => {
    setClashLog((previous) => ({ ...previous, logFilter: 'all' }))
    setQuery('')
  }

  const handleCopyAll = async () => {
    try {
      await writeText(exportText)
      showNotice.success(text.logCopied, 2000)
    } catch (error) {
      showNotice.error(error)
    }
  }

  const handleCopyOne = async (payload: string) => {
    try {
      await writeText(payload)
      showNotice.success(text.logCopied, 2000)
    } catch (error) {
      showNotice.error(error)
    }
  }

  const levelPills: Array<{ value: string; label: string }> = [
    { value: 'all', label: text.levelAll },
    { value: 'debug', label: zh ? LOG_LEVEL_ZH.debug : 'DEBUG' },
    { value: 'info', label: zh ? LOG_LEVEL_ZH.info : 'INFO' },
    { value: 'warn', label: zh ? LOG_LEVEL_ZH.warn : 'WARN' },
    { value: 'err', label: zh ? LOG_LEVEL_ZH.err : 'ERROR' },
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
          <div className="input-icon-wrap">
            <Icon name="search" />
            <input
              type="search"
              className="text-input text-input-sm"
              style={{ inlineSize: 206, blockSize: 30 }}
              value={query}
              placeholder={text.logsSearchPlaceholder}
              aria-label={text.logsSearchPlaceholder}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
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
                onSelect={(value) =>
                  setClashLog((previous) => ({
                    ...previous,
                    logFilter: value as LogFilter,
                  }))
                }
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
          <div className="table-wrap" ref={scrollRef}>
            <div
              style={{
                blockSize: virtualizer.getTotalSize(),
                position: 'relative',
                inlineSize: '100%',
              }}
            >
              {virtualRows.map((virtualRow) => {
                const item = rows[virtualRow.index]
                const expanded = expandedLog === item
                const levelLabel = zh
                  ? (LOG_LEVEL_ZH[item.type] ?? item.type)
                  : (LEVEL_LABEL[item.type] ?? item.type.toUpperCase())
                const source = logSource(
                  item.payload,
                  zh ? levelLabel : item.type,
                )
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
                    <div className="log-line">
                      <span className="log-time">{logTime(item.time)}</span>
                      <span className="log-level-cell">
                        <span
                          className={LEVEL_TAG[item.type] ?? 'tag tag-neutral'}
                        >
                          {levelLabel}
                        </span>
                      </span>
                      <span className="log-source-cell">{source}</span>
                      <span className="log-body">
                        <button
                          type="button"
                          className="log-msg-btn"
                          aria-expanded={expanded}
                          onClick={() => setExpandedLog(expanded ? null : item)}
                        >
                          {item.payload}
                        </button>
                      </span>
                    </div>
                    {expanded ? (
                      <div className="log-detail">
                        <pre className="log-detail-pre">
                          {`${item.time ?? ''}  [${levelLabel}]  ${item.payload}`}
                        </pre>
                        <div className="log-detail-foot">
                          <span className="foot-note">
                            {text.logDetailNote}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => void handleCopyOne(item.payload)}
                          >
                            {text.copyThisLog}
                          </button>
                        </div>
                      </div>
                    ) : null}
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
