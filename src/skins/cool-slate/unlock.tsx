import { memo, useCallback, useMemo, useState } from 'react'

import { useProfiles } from '@/hooks/use-profiles'
import type { UnlockItem } from '@/services/cmds'
import {
  unlockName,
  unlockRegion,
  unlockStatusLabel,
} from '@/skins/shared/labels'
import { useSkinUnlock } from '@/skins/shared/use-skin-unlock'

import { CsIcon } from './icons'
import {
  formatClockTime,
  initialsOf,
  unlockTone,
  useSurgeChinese,
  useSurgeText,
  type UnlockTone,
} from './text'
import { SurgeTopbar } from './ui'

type StatusFilter = 'all' | UnlockTone

const TONE_CLASS: Record<UnlockTone, string> = {
  unlocked: 'cs-good',
  partial: 'cs-warn',
  failed: 'cs-bad',
  pending: 'cs-neutral',
}

const UnlockCard = memo(
  ({
    item,
    zh,
    checking,
    isCheckingAll,
    onRecheck,
  }: {
    item: UnlockItem
    zh: boolean
    checking: boolean
    isCheckingAll: boolean
    onRecheck: (name: string) => void
  }) => {
    const tone = unlockTone(item.status)
    const name = unlockName(item.name, zh)
    return (
      <div className="cs-unlock-card">
        <div className="cs-uc-top">
          <div className="cs-uc-brand">
            <span className="cs-uc-mark">{initialsOf(name)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="cs-uc-name" title={name}>
                {name}
              </div>
              <div className="cs-uc-cat">
                {item.check_time
                  ? formatClockTime(item.check_time)
                  : zh
                    ? '尚未检测'
                    : 'Not checked'}
              </div>
            </div>
          </div>
          <span className="cs-region-code">
            {item.region ? unlockRegion(item.region, zh) : '--'}
          </span>
        </div>
        <div className="cs-uc-bottom">
          <span
            className={`cs-status-badge ${checking ? 'cs-neutral cs-testing' : TONE_CLASS[tone]}`}
          >
            {checking
              ? zh
                ? '检测中...'
                : 'Checking...'
              : unlockStatusLabel(item.status, zh)}
          </span>
          <button
            type="button"
            className="cs-retest-btn"
            disabled={checking || isCheckingAll}
            onClick={() => onRecheck(item.name)}
          >
            {zh ? '重测' : 'Retest'}
          </button>
        </div>
      </div>
    )
  },
)

export const Unlock = () => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const { current } = useProfiles()
  const {
    unlockItems,
    isCheckingAll,
    loadingItems,
    checkAllMedia,
    checkSingleMedia,
  } = useSkinUnlock()
  const [filter, setFilter] = useState<StatusFilter>('all')
  const loadingSet = useMemo(() => new Set(loadingItems), [loadingItems])
  const handleRecheck = useCallback(
    (name: string) => {
      void checkSingleMedia(name)
    },
    [checkSingleMedia],
  )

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
            {visibleItems.map((item) => (
              <UnlockCard
                key={item.name}
                item={item}
                zh={zh}
                checking={loadingSet.has(item.name)}
                isCheckingAll={isCheckingAll}
                onRecheck={handleRecheck}
              />
            ))}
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
