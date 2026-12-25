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
import { useClashLog } from '@/hooks/use-clash-log'
import { useLogData } from '@/hooks/use-log-data'
import { openLogsDir } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import { LOG_LEVEL_ZH } from '@/skins/shared/labels'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'

import { useSurgeChinese, useSurgeText } from './text'
import { SearchInput, SurgeTopbar } from './ui'

const LEVEL_FILTERS: Array<{ key: LogFilter; zh: string; en: string }> = [
  { key: 'all', zh: '全部', en: 'All' },
  { key: 'info', zh: LOG_LEVEL_ZH.info, en: 'Info' },
  { key: 'warn', zh: LOG_LEVEL_ZH.warning, en: 'Warning' },
  { key: 'err', zh: LOG_LEVEL_ZH.error, en: 'Error' },
  { key: 'debug', zh: LOG_LEVEL_ZH.debug, en: 'Debug' },
]

const levelLabel = (type: string) => {
  switch (type) {
    case 'info':
      return { text: 'INFO', className: 'cs-lvl-info' }
    case 'warning':
      return { text: 'WARN', className: 'cs-lvl-warn' }
    case 'error':
      return { text: 'ERROR', className: 'cs-lvl-error' }
    case 'debug':
      return { text: 'DEBUG', className: 'cs-lvl-debug' }
    default:
      return { text: type.toUpperCase(), className: 'cs-lvl-debug' }
  }
}

const LogRow = memo(({ log, zh }: { log: ILogItem; zh: boolean }) => {
  const type = log.type.toLowerCase()
  const level = levelLabel(type)
  return (
    <div className="cs-log-row">
      <span className="cs-log-time">{log.time ?? '--'}</span>
      <span className={`cs-log-level ${level.className}`}>
        {zh ? (LOG_LEVEL_ZH[type] ?? level.text) : level.text}
      </span>
      <span className="cs-log-msg">{log.payload}</span>
    </div>
  )
})

export const Logs = () => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const pageVisible = useSkinPageVisible()
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [clashLog, setClashLog] = useClashLog()
  const enableLog = clashLog.enable
  const filter = clashLog.logFilter
  const isDescending = clashLog.logOrder === 'desc'
  const virtuosoRef = useRef<VirtualListHandle>(null)
  const scrollRef = useRef({ isNearBottom: true })

  const {
    response: { data: logData },
    clearLogs,
  } = useLogData({ enabled: pageVisible })

  const filtered = useMemo(() => {
    const base = logData ?? []
    const normalized = deferredQuery.trim().toLowerCase()
    const result =
      filter === 'all' && !normalized
        ? base
        : base.filter((item) => {
            if (filter !== 'all' && !item.type.toLowerCase().includes(filter))
              return false
            if (!normalized) return true
            if (item.payload.toLowerCase().includes(normalized)) return true
            if (item.type.toLowerCase().includes(normalized)) return true
            return (item.time ?? '').toLowerCase().includes(normalized)
          })
    return isDescending ? result.slice().reverse() : result
  }, [deferredQuery, filter, isDescending, logData])

  const handleScroll = useCallback((event: Event) => {
    const element = event.currentTarget as HTMLDivElement
    scrollRef.current.isNearBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight <= 20
  }, [])

  const latestItem = filtered.length > 0 ? filtered[filtered.length - 1] : null

  useEffect(() => {
    if (isDescending || filtered.length === 0) return
    if (!scrollRef.current.isNearBottom) return
    virtuosoRef.current?.scrollToIndex(filtered.length - 1, {
      behavior: 'auto',
    })
  }, [filtered.length, isDescending, latestItem])

  const onOpenLogsDir = () => {
    void openLogsDir().catch((error: unknown) => {
      showNotice.error(error)
    })
  }

  return (
    <>
      <SurgeTopbar
        title={text('实时日志', 'Logs')}
        meta={
          enableLog
            ? text('内核日志流采集中', 'Streaming core logs')
            : text('日志采集已暂停', 'Log capture paused')
        }
        live={enableLog}
      >
        <button
          type="button"
          className="cs-ghost-btn"
          onClick={() =>
            setClashLog((previous) => ({
              ...previous,
              logOrder: previous.logOrder === 'desc' ? 'asc' : 'desc',
            }))
          }
        >
          {isDescending
            ? text('最新在顶部 ↑', 'Newest first ↑')
            : text('最新在底部 ↓', 'Newest last ↓')}
        </button>
        <button
          type="button"
          className={`cs-ghost-btn${enableLog ? '' : ' cs-active'}`}
          onClick={() =>
            setClashLog((previous) => ({
              ...previous,
              enable: !previous.enable,
            }))
          }
        >
          {enableLog ? text('暂停采集', 'Pause') : text('恢复采集', 'Resume')}
        </button>
        <button type="button" className="cs-ghost-btn" onClick={onOpenLogsDir}>
          {text('打开日志目录', 'Open log dir')}
        </button>
      </SurgeTopbar>

      <div className="cs-workspace cs-workspace--flush">
        <div className="cs-toolbar-inline">
          <div className="cs-toolbar-group">
            <div className="cs-segmented">
              {LEVEL_FILTERS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`cs-seg-btn${filter === option.key ? ' cs-active' : ''}`}
                  onClick={() =>
                    setClashLog((previous) => ({
                      ...previous,
                      logFilter: option.key,
                    }))
                  }
                >
                  {text(option.zh, option.en)}
                </button>
              ))}
            </div>
            <SearchInput
              value={query}
              onChange={setQuery}
              width={260}
              placeholder={text(
                '过滤域名、规则或错误关键字...',
                'Filter domains, rules or errors...',
              )}
            />
          </div>
          <div className="cs-toolbar-group">
            <span className="cs-panel-meta cs-mono">
              {text(`${filtered.length} 条日志`, `${filtered.length} entries`)}
            </span>
            <button
              type="button"
              className="cs-ghost-btn cs-danger"
              onClick={clearLogs}
            >
              {text('清空日志', 'Clear')}
            </button>
          </div>
        </div>

        <div className="cs-panel cs-panel--fill">
          {filtered.length > 0 ? (
            <VirtualList
              ref={virtuosoRef}
              count={filtered.length}
              estimateSize={30}
              renderItem={(index) => <LogRow log={filtered[index]} zh={zh} />}
              onScroll={handleScroll}
              style={{ flex: 1, minHeight: 0 }}
            />
          ) : (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {enableLog
                  ? text('当前缓冲中还没有日志', 'No log entries yet')
                  : text('日志采集已暂停', 'Log capture is paused')}
              </span>
              <span>
                {enableLog
                  ? text(
                      '内核产生的新日志会实时流式追加到这里',
                      'New core logs stream into this view in real time',
                    )
                  : text(
                      '点击右上角「恢复采集」继续接收内核日志',
                      'Resume capture to keep receiving core logs',
                    )}
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
