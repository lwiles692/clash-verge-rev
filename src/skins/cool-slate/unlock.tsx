import { memo, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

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
    checking,
    isCheckingAll,
    onRecheck,
  }: {
    item: UnlockItem
    checking: boolean
    isCheckingAll: boolean
    onRecheck: (name: string) => void
  }) => {
    const { t } = useTranslation()
    const tone = unlockTone(item.status)
    const name = unlockName(item.name, t)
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
                  : t('skin.coolSlate.notChecked')}
              </div>
            </div>
          </div>
          <span className="cs-region-code">
            {item.region ? unlockRegion(item.region, t) : '--'}
          </span>
        </div>
        <div className="cs-uc-bottom">
          <span
            className={`cs-status-badge ${checking ? 'cs-neutral cs-testing' : TONE_CLASS[tone]}`}
          >
            {checking
              ? t('skin.common.checkingAll')
              : unlockStatusLabel(item.status, t)}
          </span>
          <button
            type="button"
            className="cs-retest-btn"
            disabled={checking || isCheckingAll}
            onClick={() => onRecheck(item.name)}
          >
            {t('skin.coolSlate.retest')}
          </button>
        </div>
      </div>
    )
  },
)

export const Unlock = () => {
  const { t } = useTranslation()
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
      label: t('skin.common.all'),
      count: unlockItems.length,
    },
    {
      key: 'unlocked',
      label: t('skin.common.unlockStatusOk'),
      count: counts.unlocked,
    },
    {
      key: 'partial',
      label: t('skin.common.unlockStatusWarn'),
      count: counts.partial,
    },
    {
      key: 'failed',
      label: t('skin.helpers.unlock.blocked'),
      count: counts.failed,
    },
    {
      key: 'pending',
      label: t('tests.statuses.test.pending'),
      count: counts.pending,
    },
  ]

  return (
    <>
      <SurgeTopbar
        title={t('skin.coolSlate.mediaUnlock')}
        meta={
          current?.name
            ? t('skin.common.activeProfileName', { name: current.name })
            : t('skin.common.profilesSubtitleEmpty')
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
            ? t('skin.common.checkingAll')
            : t('skin.coolSlate.checkAll')}
        </button>
      </SurgeTopbar>

      <div className="cs-workspace">
        <div className="cs-panel">
          <div className="cs-summary-bar">
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {t('skin.coolSlate.fullyUnlocked')}
              </span>
              <span className="cs-sum-val" style={{ color: 'var(--green)' }}>
                {counts.unlocked}{' '}
                <span>
                  /{' '}
                  {unlockItems.length === 1
                    ? t('skin.common.itemCountOne')
                    : t('skin.common.itemCount', { n: unlockItems.length })}
                </span>
              </span>
            </div>
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {t('skin.coolSlate.partialOriginals')}
              </span>
              <span className="cs-sum-val" style={{ color: 'var(--amber)' }}>
                {counts.partial}
              </span>
            </div>
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {t('skin.coolSlate.unsupportedBlocked')}
              </span>
              <span className="cs-sum-val" style={{ color: 'var(--red)' }}>
                {counts.failed}
              </span>
            </div>
            <div className="cs-sum-item">
              <span className="cs-sum-label">
                {t('skin.common.unlockCheckTime')}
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
            {t('skin.coolSlate.unlockHelp')}
          </span>
        </div>

        {visibleItems.length > 0 ? (
          <div className="cs-unlock-grid">
            {visibleItems.map((item) => (
              <UnlockCard
                key={item.name}
                item={item}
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
                  ? t('skin.coolSlate.noUnlockChecks')
                  : t('skin.coolSlate.noUnlockItemsFiltered')}
              </span>
              <span>{t('skin.coolSlate.checkAllHint')}</span>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
