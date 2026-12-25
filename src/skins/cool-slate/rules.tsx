import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { VirtualList, type SearchState } from '@/components/base'
import { ProviderButton } from '@/components/rule/provider-button'
import { usePageSearch } from '@/hooks/use-page-search'
import { useProviderUpdates } from '@/hooks/use-provider-updates'
import { useAppRefreshers, useRulesData } from '@/providers/app-data-context'
import { SkinSearchOptions } from '@/skins/shared/skin-search-options'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import type { TranslationKey } from '@/types/generated/i18n-keys'
import { buildRegex, compileStringMatcher } from '@/utils/search-matcher'

import { CsIcon } from './icons'
import {
  formatClockTime,
  formatCompactCount,
  ruleBucket,
  ruleTypeLabel,
} from './text'
import { SearchInput, SurgeTopbar } from './ui'

const REFRESH_THROTTLE_MS = 15_000

type Translate = ReturnType<typeof useTranslation>['t']

const BEHAVIOR_KEYS: Record<string, TranslationKey> = {
  Classical: 'skin.coolSlate.behavior.classical',
  Domain: 'skin.coolSlate.behavior.domain',
  IpCidr: 'skin.coolSlate.behavior.ipCidr',
}

const behaviorLabel = (behavior: string, t: Translate) => {
  const key = BEHAVIOR_KEYS[behavior]
  return key ? t(key) : behavior
}

interface IndexedRule {
  lineNo: number
  label: string
  bucket: string
  payload: string
  proxy: string
  size: number
}

const RuleRow = memo(
  ({
    index,
    label,
    payload,
    proxy,
    size,
  }: {
    index: number
    label: string
    payload: string
    proxy: string
    size: number
  }) => {
    const { t } = useTranslation()
    const isDirect = proxy === 'DIRECT'
    const isReject = proxy === 'REJECT' || proxy === 'REJECT-DROP'
    return (
      <div className="cs-vrow cs-rule-cols">
        <span className="cs-line-no">{String(index).padStart(3, '0')}</span>
        <span>
          <span className="cs-type-pill">{label}</span>
        </span>
        <span className="cs-mono" style={{ fontWeight: 500 }} title={payload}>
          {payload || '--'}
        </span>
        <span>
          <span
            className={`cs-route-pill${isDirect ? ' cs-direct' : isReject ? ' cs-reject' : ''}`}
          >
            {isDirect || isReject ? (
              proxy
            ) : (
              <>
                <span className="cs-region-code">POL</span>
                {proxy || '--'}
              </>
            )}
          </span>
        </span>
        <span className="cs-rule-text cs-align-right">
          {size > 0
            ? t('skin.common.ruleCount', { n: size.toLocaleString() })
            : '--'}
        </span>
      </div>
    )
  },
)

export const Rules = () => {
  const { t } = useTranslation()
  const { searchState, match, onSearch } = usePageSearch('rules')
  const pageVisible = useSkinPageVisible()
  const { rules, ruleProviders } = useRulesData()
  const { refreshRules, refreshRuleProviders } = useAppRefreshers()
  const { updating, updateAllProviders } = useProviderUpdates('rule', () =>
    Object.keys(ruleProviders),
  )
  const [bucket, setBucket] = useState('all')
  const [policy, setPolicy] = useState('all')
  const lastRefreshRef = useRef(0)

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

  useEffect(() => {
    if (!pageVisible) return
    const now = Date.now()
    if (rules.length > 0 && now - lastRefreshRef.current < REFRESH_THROTTLE_MS)
      return
    lastRefreshRef.current = now
    Promise.all([refreshRules(), refreshRuleProviders()]).catch(console.error)
  }, [refreshRules, refreshRuleProviders, pageVisible, rules.length])

  const providers = useMemo(() => Object.values(ruleProviders), [ruleProviders])

  const { indexedRules, buckets, policies } = useMemo(() => {
    const foundBuckets = new Set<string>()
    const policyCounts = new Map<string, number>()
    const indexed = new Array<IndexedRule>(rules.length)

    for (let index = 0; index < rules.length; index += 1) {
      const rule = rules[index]
      const label = ruleTypeLabel(rule.type)
      const itemBucket = ruleBucket(label)
      foundBuckets.add(itemBucket)
      if (rule.proxy) {
        policyCounts.set(rule.proxy, (policyCounts.get(rule.proxy) ?? 0) + 1)
      }
      indexed[index] = {
        lineNo: index + 1,
        label,
        bucket: itemBucket,
        payload: rule.payload,
        proxy: rule.proxy,
        size: rule.size ?? 0,
      }
    }

    return {
      indexedRules: indexed,
      buckets: Array.from(foundBuckets),
      policies: Array.from(policyCounts.entries())
        .sort((left, right) => right[1] - left[1])
        .map(([name]) => name),
    }
  }, [rules])

  const activeBucket =
    bucket === 'all' || buckets.includes(bucket) ? bucket : 'all'
  const activePolicy =
    policy === 'all' || policies.includes(policy) ? policy : 'all'

  const hasSearch = searchState.text.trim() !== ''
  const hasFilters =
    activeBucket !== 'all' || activePolicy !== 'all' || hasSearch

  const filtered = useMemo(() => {
    if (!hasFilters) return indexedRules
    return indexedRules.filter((entry) => {
      if (activeBucket !== 'all' && entry.bucket !== activeBucket) return false
      if (activePolicy !== 'all' && entry.proxy !== activePolicy) return false
      if (
        hasSearch &&
        !(match(entry.payload) || match(entry.proxy) || match(entry.label))
      ) {
        return false
      }
      return true
    })
  }, [activeBucket, activePolicy, hasFilters, hasSearch, indexedRules, match])

  const resetFilters = () => {
    setBucket('all')
    setPolicy('all')
    applySearch({
      text: '',
      matchCase: false,
      matchWholeWord: false,
      useRegularExpression: false,
    })
  }

  const isUpdating = updating.size > 0

  return (
    <>
      <SurgeTopbar
        title={t('skin.nav.rules')}
        meta={t('skin.common.rulesSummary', {
          rules: rules.length.toLocaleString(),
          providers: providers.length,
        })}
        monospace
      >
        <ProviderButton />
        <button
          type="button"
          className="cs-ghost-btn"
          disabled={isUpdating || providers.length === 0}
          onClick={() => {
            void updateAllProviders()
          }}
        >
          <CsIcon name="refresh" size={13} strokeWidth={1.9} />
          {isUpdating
            ? t('skin.common.updating')
            : t('skin.coolSlate.updateProviders')}
        </button>
      </SurgeTopbar>

      <div className="cs-workspace cs-workspace--flush">
        {providers.length > 0 ? (
          <div className="cs-provider-strip">
            {providers.slice(0, 3).map((provider) => {
              const policyName =
                typeof provider.proxy === 'string' ? provider.proxy : undefined
              const behavior =
                typeof provider.behavior === 'string'
                  ? behaviorLabel(provider.behavior, t)
                  : provider.behavior.Unknown
              return (
                <div key={provider.name} className="cs-prov-card">
                  <div style={{ minWidth: 0 }}>
                    <div className="cs-prov-name">{provider.name}</div>
                    <div className="cs-prov-sub">
                      {provider.ruleCount === 1
                        ? t('skin.common.ruleCountOne')
                        : t('skin.common.ruleCount', {
                            n: provider.ruleCount.toLocaleString(),
                          })}{' '}
                      · {behavior} ·{' '}
                      {provider.updatedAt
                        ? formatClockTime(provider.updatedAt)
                        : '--'}
                    </div>
                  </div>
                  <span
                    className={`cs-status-badge ${policyName ? 'cs-accent' : 'cs-neutral'}`}
                  >
                    {policyName ?? behavior}
                  </span>
                </div>
              )
            })}
          </div>
        ) : null}

        <div className="cs-toolbar-inline">
          <div className="cs-toolbar-group cs-rule-filters">
            <SearchInput
              value={searchState.text}
              onChange={(text) => applySearch({ ...searchState, text })}
              width={280}
              placeholder={t('skin.coolSlate.searchRules')}
            />
            <select
              className="cs-set-select"
              aria-label={t('skin.coolSlate.ruleType')}
              value={activeBucket}
              onChange={(event) => setBucket(event.target.value)}
            >
              <option value="all">{t('skin.common.ruleTypeAll')}</option>
              {buckets.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select
              className="cs-set-select"
              aria-label={t('skin.coolSlate.targetPolicy')}
              value={activePolicy}
              onChange={(event) => setPolicy(event.target.value)}
            >
              <option value="all">{t('skin.common.policyAll')}</option>
              {policies.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="cs-toolbar-group">
            <SkinSearchOptions
              searchState={searchState}
              onChange={applySearch}
              invalidRegex={invalidRegex}
            />
            <span className="cs-panel-meta cs-mono">
              {t('skin.common.rulesMatched', {
                n: formatCompactCount(filtered.length),
              })}
            </span>
          </div>
        </div>

        <div className="cs-panel cs-panel--fill">
          <div className="cs-vhead cs-rule-cols">
            <span>#</span>
            <span>{t('profiles.modals.profileForm.fields.type')}</span>
            <span>{t('skin.common.colRulePayload')}</span>
            <span>{t('skin.common.colRulePolicy')}</span>
            <span className="cs-align-right">{t('skin.common.source')}</span>
          </div>
          {filtered.length > 0 ? (
            <VirtualList
              count={filtered.length}
              estimateSize={34}
              fixedSize
              getItemKey={(index) => filtered[index].lineNo}
              renderItem={(index) => {
                const rule = filtered[index]
                return (
                  <RuleRow
                    index={rule.lineNo}
                    label={rule.label}
                    payload={rule.payload}
                    proxy={rule.proxy}
                    size={rule.size}
                  />
                )
              }}
              style={{ flex: 1, minHeight: 0 }}
            />
          ) : (
            <div className="cs-empty">
              <span className="cs-empty-title">
                {t('skin.common.noRuleMatch')}
              </span>
              <span>
                {rules.length === 0
                  ? t('skin.coolSlate.rulesNotLoaded')
                  : t('skin.common.rulesLoadedHint', { n: rules.length })}
              </span>
              {hasFilters && rules.length > 0 ? (
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={resetFilters}
                >
                  {t('skin.common.resetFilters')}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
