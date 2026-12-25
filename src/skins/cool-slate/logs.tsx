import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  VirtualList,
  type SearchState,
  type VirtualListHandle,
} from '@/components/base'
import { useClashLog } from '@/hooks/use-clash-log'
import { useLogData } from '@/hooks/use-log-data'
import { usePageSearch } from '@/hooks/use-page-search'
import { openLogsDir } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import { logLevelLabel } from '@/skins/shared/labels'
import { highlightSearchMatches } from '@/skins/shared/search-highlight'
import { SkinSearchOptions } from '@/skins/shared/skin-search-options'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import type { TranslationKey } from '@/types/generated/i18n-keys'
import { buildRegex, compileStringMatcher } from '@/utils/search-matcher'

import { CsModal, SearchInput, SurgeTopbar } from './ui'

const LEVEL_FILTERS: Array<{ key: LogFilter; labelKey: TranslationKey }> = [
  { key: 'all', labelKey: 'shared.filters.logLevels.all' },
  { key: 'info', labelKey: 'shared.filters.logLevels.info' },
  { key: 'warn', labelKey: 'shared.filters.logLevels.warn' },
  { key: 'err', labelKey: 'shared.filters.logLevels.error' },
  { key: 'debug', labelKey: 'shared.filters.logLevels.debug' },
]

const LEVEL_CLASS: Record<string, string> = {
  info: 'cs-lvl-info',
  warning: 'cs-lvl-warn',
  error: 'cs-lvl-error',
  debug: 'cs-lvl-debug',
}

const highlightMessage = (payload: string, searchState: SearchState) => {
  let offset = 0
  return highlightSearchMatches(payload, searchState).map((segment) => {
    const key = `${offset}:${segment.match ? 'match' : 'text'}`
    offset += segment.text.length
    return segment.match ? (
      <mark key={key} className="cs-search-mark">
        {segment.text}
      </mark>
    ) : (
      <span key={key}>{segment.text}</span>
    )
  })
}

const LogRow = memo(
  ({ log, searchState }: { log: ILogItem; searchState: SearchState }) => {
    const { t } = useTranslation()
    const type = log.type.toLowerCase()
    const time = log.time ?? ''
    const level = logLevelLabel(type, t)
    return (
      <div className="cs-log-row">
        <span className="cs-log-time">
          {time ? highlightMessage(time, searchState) : '--'}
        </span>
        <span className={`cs-log-level ${LEVEL_CLASS[type] ?? 'cs-lvl-debug'}`}>
          {highlightMessage(level, searchState)}
        </span>
        <span className="cs-log-msg">
          {highlightMessage(log.payload ?? '', searchState)}
        </span>
      </div>
    )
  },
)

export const Logs = () => {
  const { t } = useTranslation()
  const { searchState, match, onSearch } = usePageSearch('logs')
  const pageVisible = useSkinPageVisible()
  const [clashLog, setClashLog] = useClashLog()
  const [confirmClear, setConfirmClear] = useState(false)
  const enableLog = clashLog.enable
  const filter = clashLog.logFilter
  const isDescending = clashLog.logOrder === 'desc'
  const virtuosoRef = useRef<VirtualListHandle>(null)
  const scrollRef = useRef({ isNearBottom: true })

  const {
    response: { data: logData },
    clearLogs,
  } = useLogData({ enabled: pageVisible })
  const hasLogs = (logData?.length ?? 0) > 0
  const hasSearch = searchState.text.trim() !== ''
  const hasFilters = filter !== 'all' || hasSearch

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

  const filtered = useMemo(() => {
    const base = logData ?? []
    const result =
      filter === 'all' && !hasSearch
        ? base
        : base.filter((item) => {
            if (filter !== 'all' && !item.type.toLowerCase().includes(filter))
              return false
            if (!hasSearch) return true
            return (
              match(`${item.time || ''} ${item.type} ${item.payload}`) ||
              match(item.payload) ||
              match(item.type) ||
              match(logLevelLabel(item.type, t)) ||
              match(item.time ?? '')
            )
          })
    return isDescending ? result.slice().reverse() : result
  }, [filter, hasSearch, isDescending, logData, match, t])

  const resetFilters = () => {
    setClashLog((previous) => ({ ...previous, logFilter: 'all' }))
    applySearch({
      text: '',
      matchCase: false,
      matchWholeWord: false,
      useRegularExpression: false,
    })
  }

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
        title={t('skin.nav.logs')}
        meta={
          enableLog
            ? t('skin.common.logLive')
            : t('skin.coolSlate.logCapturePaused')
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
            ? t('skin.coolSlate.newestFirst')
            : t('skin.coolSlate.newestLast')}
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
          {enableLog ? t('shared.actions.pause') : t('shared.actions.resume')}
        </button>
        <button type="button" className="cs-ghost-btn" onClick={onOpenLogsDir}>
          {t('skin.common.openLogDir')}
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
                  {t(option.labelKey)}
                </button>
              ))}
            </div>
            <SearchInput
              value={searchState.text}
              onChange={(text) => applySearch({ ...searchState, text })}
              width={260}
              placeholder={t('skin.coolSlate.searchLogs')}
            />
            <SkinSearchOptions
              searchState={searchState}
              onChange={applySearch}
              invalidRegex={invalidRegex}
            />
          </div>
          <div className="cs-toolbar-group">
            <span className="cs-panel-meta cs-mono">
              {filtered.length === 1
                ? t('skin.common.logCountOne')
                : t('skin.common.logCount', { n: filtered.length })}
            </span>
            <button
              type="button"
              className="cs-ghost-btn cs-danger"
              disabled={!hasLogs}
              onClick={() => setConfirmClear(true)}
            >
              {t('skin.common.clearLogs')}
            </button>
          </div>
        </div>

        <div className="cs-panel cs-panel--fill">
          {filtered.length > 0 ? (
            <VirtualList
              ref={virtuosoRef}
              count={filtered.length}
              estimateSize={30}
              renderItem={(index) => (
                <LogRow log={filtered[index]} searchState={searchState} />
              )}
              onScroll={handleScroll}
              style={{ flex: 1, minHeight: 0 }}
            />
          ) : hasFilters && hasLogs ? (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {t('skin.common.noLogMatch')}
              </span>
              <span>{t('skin.coolSlate.noLogsFiltered')}</span>
              <button
                type="button"
                className="cs-ghost-btn"
                onClick={resetFilters}
              >
                {t('skin.common.resetFilters')}
              </button>
            </div>
          ) : (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {enableLog
                  ? t('skin.coolSlate.noLogEntries')
                  : t('skin.coolSlate.logCapturePaused')}
              </span>
              <span>
                {enableLog
                  ? t('skin.coolSlate.logsStreamingHint')
                  : t('skin.coolSlate.resumeCaptureHint')}
              </span>
            </div>
          )}
        </div>
      </div>
      <CsModal
        open={confirmClear}
        size={420}
        title={
          (logData?.length ?? 0) === 1
            ? t('skin.common.clearLogs')
            : t('skin.common.clearBuffer', { n: logData?.length ?? 0 })
        }
        onClose={() => setConfirmClear(false)}
        footer={
          <>
            <button
              type="button"
              className="cs-ghost-btn"
              onClick={() => setConfirmClear(false)}
            >
              {t('shared.actions.cancel')}
            </button>
            <button
              type="button"
              className="cs-tiny-btn cs-danger"
              onClick={() => {
                clearLogs()
                setConfirmClear(false)
              }}
            >
              {t('shared.actions.clear')}
            </button>
          </>
        }
      >
        <p>
          {(logData?.length ?? 0) === 1
            ? t('skin.common.logCountOne')
            : t('skin.common.logCount', { n: logData?.length ?? 0 })}
        </p>
      </CsModal>
    </>
  )
}
