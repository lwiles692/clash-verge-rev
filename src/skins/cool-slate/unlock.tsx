import { useMemo, useState } from 'react'

import { useProfiles } from '@/hooks/use-profiles'
import { useSkinUnlock } from '@/skins/shared/use-skin-unlock'

import { CsIcon } from './icons'
import {
  formatClockTime,
  initialsOf,
  unlockTone,
  useSurgeText,
  type UnlockTone,
} from './text'
import { SurgeTopbar } from './ui'

type StatusFilter = 'all' | UnlockTone

const STATUS_LABELS: Record<string, { zh: string; en: string }> = {
  Yes: { zh: '完整解锁', en: 'Unlocked' },
  'Originals Only': { zh: '仅自制剧', en: 'Originals only' },
  Soon: { zh: '即将上线', en: 'Coming soon' },
  Risky: { zh: '部分受限', en: 'Risky' },
  Completed: { zh: '已完成', en: 'Completed' },
  No: { zh: '不支持', en: 'Unsupported' },
  Blocked: { zh: '已封锁', en: 'Blocked' },
  'Disallowed ISP': { zh: 'ISP 受限', en: 'Disallowed ISP' },
  'Unsupported Country/Region': {
    zh: '不支持该地区',
    en: 'Unsupported region',
  },
}

const TONE_CLASS: Record<UnlockTone, string> = {
  unlocked: 'cs-good',
  partial: 'cs-warn',
  failed: 'cs-bad',
  pending: 'cs-neutral',
}

const statusLabel = (
  status: string,
  text: (zh: string, en: string) => string,
) => {
  const mapped = STATUS_LABELS[status]
  return mapped ? text(mapped.zh, mapped.en) : status
}

export const Unlock = () => {
  const text = useSurgeText()
  const { current } = useProfiles()
  const {
    unlockItems,
    isCheckingAll,
    loadingItems,
    checkAllMedia,
    checkSingleMedia,
  } = useSkinUnlock()
  const [filter, setFilter] = useState<StatusFilter>('all')

  const counts = useMemo(() => {
    const result: Record<UnlockTone, number> = {
      unlocked: 0,
      partial: 0,
      failed: 0,
      pending: 0,
    }
    for (const item of unlockItems) {
      result[unlockTone(item.status)] += 1
    }
    return result
  }, [unlockItems])

  const lastChecked = useMemo(() => {
    let latest = ''
    for (const item of unlockItems) {
      if (item.check_time && item.check_time > latest) {
        latest = item.check_time
      }
    }
    return formatClockTime(latest)
  }, [unlockItems])

  const visibleItems = useMemo(
    () =>
      filter === 'all'
        ? unlockItems
        : unlockItems.filter((item) => unlockTone(item.status) === filter),
    [filter, unlockItems],
  )

  const filters: Array<{ key: StatusFilter; label: string; count: number }> = [
    {
      key: 'all',
      label: text('全部', 'All'),
      count: unlockItems.length,
    },
    {
      key: 'unlocked',
      label: text('已解锁', 'Unlocked'),
      count: counts.unlocked,
    },
    {
      key: 'partial',
      label: text('部分', 'Partial'),
      count: counts.partial,
    },
    {
      key: 'failed',
      label: text('未解锁', 'Blocked'),
      count: counts.failed,
    },
    {
      key: 'pending',
      label: text('待检测', 'Pending'),
      count: counts.pending,
    },
  ]

  return (
    <>
      <SurgeTopbar
        title={text('流媒体解锁', 'Media unlock')}
        meta={
          current?.name
            ? text(
                `当前配置 · ${current.name}`,
                `Active profile · ${current.name}`,
              )
            : text('未选择配置', 'No active profile')
        }
        monospace
      >
        <button
          type="button"
          className="cs-primary-btn"
          disabled={
            isCheckingAll || loadingItems.length > 0 || unlockItems.length === 0
          }
          onClick={() => {
            void checkAllMedia()
          }}
        >
          <CsIcon name="refresh" size={13} strokeWidth={2} />
          {isCheckingAll
            ? text('检测中...', 'Checking...')
            : text('重新检测全部', 'Check all')}
        </button>
      </SurgeTopbar>

      <div className="cs-workspace">
        <div className="cs-panel">
          <div className="cs-summary-bar">
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {text('完整解锁', 'Fully unlocked')}
              </span>
              <span className="cs-sum-val" style={{ color: 'var(--green)' }}>
                {counts.unlocked}{' '}
                <span>
                  / {unlockItems.length} {text('项', 'items')}
                </span>
              </span>
            </div>
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {text('部分 / 仅自制剧', 'Partial / originals')}
              </span>
              <span className="cs-sum-val" style={{ color: 'var(--amber)' }}>
                {counts.partial}
              </span>
            </div>
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {text('不支持 / 受限', 'Unsupported / blocked')}
              </span>
              <span className="cs-sum-val" style={{ color: 'var(--red)' }}>
                {counts.failed}
              </span>
            </div>
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {text('最近检测时间', 'Last checked')}
              </span>
              <span
                className="cs-sum-val"
                style={{ fontSize: 14, paddingTop: 3 }}
              >
                {lastChecked}
              </span>
            </div>
          </div>
        </div>

        <div className="cs-toolbar-inline">
          <div className="cs-toolbar-group">
            {filters.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`cs-pill-tab${filter === option.key ? ' cs-active' : ''}`}
                onClick={() => setFilter(option.key)}
              >
                {option.label}
                <span className="cs-cnt">{option.count}</span>
              </button>
            ))}
          </div>
          <span className="cs-panel-meta">
            {text(
              '按当前分流规则路由测试各平台实际可用地区',
              'Tests each platform through the active routing rules',
            )}
          </span>
        </div>

        {visibleItems.length > 0 ? (
          <div className="cs-unlock-grid">
            {visibleItems.map((item) => {
              const tone = unlockTone(item.status)
              const checking = loadingItems.includes(item.name)
              return (
                <div key={item.name} className="cs-unlock-card">
                  <div className="cs-uc-top">
                    <div className="cs-uc-brand">
                      <span className="cs-uc-mark">
                        {initialsOf(item.name)}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="cs-uc-name" title={item.name}>
                          {item.name}
                        </div>
                        <div className="cs-uc-cat">
                          {item.check_time
                            ? formatClockTime(item.check_time)
                            : text('尚未检测', 'Not checked')}
                        </div>
                      </div>
                    </div>
                    <span className="cs-region-code">
                      {item.region || '--'}
                    </span>
                  </div>
                  <div className="cs-uc-bottom">
                    <span
                      className={`cs-status-badge ${checking ? 'cs-neutral cs-testing' : TONE_CLASS[tone]}`}
                    >
                      {checking
                        ? text('检测中...', 'Checking...')
                        : statusLabel(item.status, text)}
                    </span>
                    <button
                      type="button"
                      className="cs-retest-btn"
                      disabled={checking || isCheckingAll}
                      onClick={() => {
                        void checkSingleMedia(item.name)
                      }}
                    >
                      {text('重测', 'Retest')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="cs-panel">
            <div className="cs-empty">
              <span className="cs-empty-title">
                {unlockItems.length === 0
                  ? text('暂无可检测的服务项目', 'No unlock checks available')
                  : text(
                      '当前筛选条件下没有项目',
                      'No items match the current filter',
                    )}
              </span>
              <span>
                {text(
                  '点击右上角「重新检测全部」开始检测',
                  'Run “Check all” to start probing services',
                )}
              </span>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
