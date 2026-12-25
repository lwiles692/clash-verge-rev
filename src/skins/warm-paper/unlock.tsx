import { memo, useCallback, useMemo, useState } from 'react'

import type { UnlockItem } from '@/services/cmds'
import {
  unlockName,
  unlockRegion,
  unlockStatusLabel,
} from '@/skins/shared/labels'
import { useSkinUnlock } from '@/skins/shared/use-skin-unlock'

import { useWpIsZh, useWpText } from './i18n'
import {
  EmptyState,
  Icon,
  PageHeader,
  Segmented,
  type WpIconName,
} from './primitives'

type UnlockTone = 'ok' | 'warn' | 'error' | 'pending'

const classifyStatus = (status: string): UnlockTone => {
  if (status === 'Yes') return 'ok'
  if (status === 'Pending') return 'pending'
  if (status === 'Soon' || status === 'Risky' || status === 'Originals Only') {
    return 'warn'
  }
  return 'error'
}

const SERVICE_ICONS: Array<{ match: RegExp; icon: WpIconName }> = [
  { match: /netflix/i, icon: 'tv' },
  { match: /youtube/i, icon: 'play' },
  { match: /disney/i, icon: 'film' },
  { match: /spotify|music/i, icon: 'music' },
  { match: /tiktok/i, icon: 'globe' },
  { match: /openai|chatgpt|claude/i, icon: 'chat' },
]

const serviceIcon = (name: string): WpIconName =>
  SERVICE_ICONS.find((entry) => entry.match.test(name))?.icon ?? 'shield'

const TONE_BADGE: Record<UnlockTone, string> = {
  ok: 'status-badge status-ok',
  warn: 'status-badge status-warn',
  error: 'status-badge status-danger',
  pending: 'status-badge status-neutral',
}

const TONE_DOT: Record<UnlockTone, string> = {
  ok: 'dot-green',
  warn: 'dot-amber',
  error: 'dot-red',
  pending: 'dot-gray',
}

const ServiceCard = memo(
  ({
    item,
    zh,
    checking,
    isCheckingAll,
    text,
    onRecheck,
  }: {
    item: UnlockItem
    zh: boolean
    checking: boolean
    isCheckingAll: boolean
    text: ReturnType<typeof useWpText>
    onRecheck: (name: string) => void
  }) => {
    const tone = classifyStatus(item.status)
    const label =
      tone === 'ok'
        ? text.unlockStatusOk
        : tone === 'warn'
          ? text.unlockStatusWarn
          : tone === 'error'
            ? text.unlockStatusBadgeRed
            : text.unlockStatusPending
    const desc =
      tone === 'ok'
        ? text.unlockReachable
        : tone === 'pending'
          ? text.unlockNotChecked
          : !zh && !/\p{Script=Han}/u.test(item.status)
            ? item.status
            : unlockStatusLabel(item.status, zh)

    return (
      <article className="service-card">
        <div className="service-head">
          <div className="service-name-wrap">
            <div className="service-icon">
              <Icon name={serviceIcon(item.name)} />
            </div>
            <div>
              <h2 className="service-title">{unlockName(item.name, zh)}</h2>
              <div className="service-cat">
                {item.region
                  ? `${text.unlockRegion} ${unlockRegion(item.region, zh)}`
                  : text.unlockNoRegion}
              </div>
            </div>
          </div>
          <span className={TONE_BADGE[tone]}>
            <span className={`dot ${TONE_DOT[tone]}`} />
            {label}
          </span>
        </div>
        <p className="service-desc">{desc}</p>
        <div className="service-foot">
          <span className="foot-note">
            {item.check_time
              ? `${text.unlockCheckTime} ${item.check_time}`
              : '--'}
          </span>
          <div className="service-foot-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={checking || isCheckingAll}
              onClick={() => onRecheck(item.name)}
            >
              {checking ? (
                <>
                  <span className="spinner-inline" />
                  {text.testing}
                </>
              ) : (
                text.unlockRecheck
              )}
            </button>
          </div>
        </div>
      </article>
    )
  },
)

export const Unlock = () => {
  const text = useWpText()
  const zh = useWpIsZh()
  const {
    unlockItems,
    isCheckingAll,
    loadingItems,
    checkAllMedia,
    checkSingleMedia,
  } = useSkinUnlock()
  const [filter, setFilter] = useState<'all' | 'abnormal'>('all')
  const loadingSet = useMemo(() => new Set(loadingItems), [loadingItems])
  const handleRecheck = useCallback(
    (name: string) => {
      void checkSingleMedia(name)
    },
    [checkSingleMedia],
  )

  const counts = useMemo(() => {
    const result = { ok: 0, warn: 0, error: 0, pending: 0 }
    for (const item of unlockItems) {
      result[classifyStatus(item.status)] += 1
    }
    return result
  }, [unlockItems])

  const lastCheckTime = useMemo(() => {
    let latest = ''
    for (const item of unlockItems) {
      if (item.check_time && item.check_time > latest) {
        latest = item.check_time
      }
    }
    return latest
  }, [unlockItems])

  const abnormalCount = counts.warn + counts.error
  const hasPending = counts.pending > 0

  const visibleItems = useMemo(() => {
    if (filter === 'all') return unlockItems
    return unlockItems.filter((item) => {
      const tone = classifyStatus(item.status)
      return tone === 'warn' || tone === 'error'
    })
  }, [filter, unlockItems])

  const checkedCount = unlockItems.length - loadingItems.length
  const progressPercent =
    unlockItems.length > 0
      ? Math.round((checkedCount / unlockItems.length) * 100)
      : 0

  return (
    <div className="content" style={{ paddingTop: 22, paddingBlockEnd: 22 }}>
      <PageHeader
        title={text.unlockTitle}
        style={{ marginBlockEnd: 16 }}
        subtitle={text.unlockSubtitle}
        actions={
          <button
            type="button"
            className={`btn btn-primary${isCheckingAll ? ' is-loading' : ''}`}
            style={{ minInlineSize: 106 }}
            disabled={
              unlockItems.length === 0 ||
              isCheckingAll ||
              loadingItems.length > 0
            }
            aria-busy={isCheckingAll}
            onClick={() => void checkAllMedia()}
          >
            <Icon name="play" />
            {isCheckingAll ? text.checkingAll : text.runAllChecks}
          </button>
        }
      />

      <section
        className="card"
        style={{ padding: '14px 20px', marginBlockEnd: 14 }}
        aria-label={text.unlockTitle}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--text-primary)',
              }}
            >
              {isCheckingAll
                ? text.unlockSummaryRunning
                : unlockItems.length === 0
                  ? text.unlockSummaryIdle
                  : hasPending
                    ? `${text.unlockSummaryIncomplete} · ${text.unlockCheckTime} ${lastCheckTime || '--'}`
                    : `${text.unlockSummaryDone} · ${lastCheckTime || '--'}`}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBlockStart: 8,
                flexWrap: 'wrap',
              }}
            >
              <span className="status-badge status-ok">
                <span className="dot dot-green" />
                {counts.ok}
                {text.unlockCountOk}
              </span>
              <span className="status-badge status-warn">
                <span className="dot dot-amber" />
                {counts.warn}
                {text.unlockCountWarn}
              </span>
              <span className="status-badge status-danger">
                <span className="dot dot-red" />
                {counts.error}
                {text.unlockCountError}
              </span>
              <span className="status-badge status-neutral">
                <span className="dot dot-gray" />
                {counts.pending}
                {text.unlockCountPending}
              </span>
            </div>
          </div>
          <Segmented
            compact
            label={text.unlockTitle}
            value={filter}
            onChange={setFilter}
            options={[
              {
                value: 'all' as const,
                label: `${text.filterAll} (${unlockItems.length})`,
              },
              {
                value: 'abnormal' as const,
                label: `${text.filterAbnormal} (${abnormalCount})`,
              },
            ]}
          />
        </div>
        {isCheckingAll ? (
          <div className="progress-track">
            <span
              className="progress-fill"
              style={{ ['--p' as string]: `${progressPercent}%` }}
            />
          </div>
        ) : null}
      </section>

      {unlockItems.length === 0 ? (
        <div
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border-hairline)',
            borderRadius: 'var(--card-radius)',
            padding: 20,
          }}
        >
          <EmptyState
            icon="shield"
            title={text.unlockNoItems}
            desc={text.unlockNoItemsDesc}
          />
        </div>
      ) : visibleItems.length === 0 ? (
        <div
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border-hairline)',
            borderRadius: 'var(--card-radius)',
            padding: 20,
          }}
        >
          <EmptyState
            icon="shield"
            title={hasPending ? text.unlockPendingEmpty : text.unlockEmptyOk}
            desc={
              hasPending ? text.unlockPendingEmptyDesc : text.unlockEmptyOkDesc
            }
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFilter('all')}
              >
                {text.filterAll}
              </button>
            }
          />
        </div>
      ) : (
        <div className="service-grid">
          {visibleItems.map((item) => (
            <ServiceCard
              key={item.name}
              item={item}
              zh={zh}
              checking={loadingSet.has(item.name)}
              isCheckingAll={isCheckingAll}
              text={text}
              onRecheck={handleRecheck}
            />
          ))}
        </div>
      )}
    </div>
  )
}
