import { useVirtualizer } from '@tanstack/react-virtual'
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
import type { Rule } from 'tauri-plugin-mihomo-api'

import type { SearchState } from '@/components/base'
import { ProviderButton } from '@/components/rule/provider-button'
import { usePageSearch } from '@/hooks/use-page-search'
import { useAppRefreshers, useRulesData } from '@/providers/app-data-context'
import { SkinSearchOptions } from '@/skins/shared/skin-search-options'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'
import { buildRegex, compileStringMatcher } from '@/utils/search-matcher'

import { useWpText } from './i18n'
import { EmptyState, Icon, PageHeader } from './primitives'

const ROW_HEIGHT = 36
const REFRESH_THROTTLE_MS = 15_000

const RULE_TYPE_NAMES: Record<string, string> = {
  GeoIP: 'GEOIP',
  SrcGeoIP: 'SRC-GEOIP',
  GeoSite: 'GEOSITE',
  IPCIDR: 'IP-CIDR',
  SrcIPCIDR: 'SRC-IP-CIDR',
  IPSuffix: 'IP-SUFFIX',
  SrcIPSuffix: 'SRC-IP-SUFFIX',
  IPASN: 'IP-ASN',
  SrcIPASN: 'SRC-IP-ASN',
  ProcessName: 'PROCESS-NAME',
  ProcessPath: 'PROCESS-PATH',
  ProcessNameRegex: 'PROCESS-NAME-REGEX',
  ProcessPathRegex: 'PROCESS-PATH-REGEX',
  DomainSuffix: 'DOMAIN-SUFFIX',
  DomainKeyword: 'DOMAIN-KEYWORD',
  DomainRegex: 'DOMAIN-REGEX',
  DomainWildcard: 'DOMAIN-WILDCARD',
  RuleSet: 'RULE-SET',
  SrcPort: 'SRC-PORT',
  DstPort: 'DST-PORT',
  InPort: 'IN-PORT',
  InUser: 'IN-USER',
  InName: 'IN-NAME',
  InType: 'IN-TYPE',
  Match: 'MATCH',
}

const ruleTypeLabel = (type: Rule['type']) => {
  if (typeof type !== 'string') return 'UNKNOWN'
  const known = RULE_TYPE_NAMES[type]
  if (known) return known
  return type
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toUpperCase()
}

const tagClassForType = (label: string) => {
  if (label === 'GEOIP' || label === 'GEOSITE') return 'tag tag-green'
  if (label.startsWith('IP-') || label.includes('PORT') || label === 'IPCIDR')
    return 'tag tag-cyan'
  if (label.startsWith('PROCESS')) return 'tag tag-neutral'
  return 'tag tag-purple'
}

const policyDot = (proxy: string) => {
  const upper = proxy.toUpperCase()
  if (upper === 'DIRECT') return 'var(--cyan)'
  if (upper.startsWith('REJECT')) return 'var(--red-fg)'
  return 'var(--purple)'
}

interface IndexedRule {
  order: number
  typeLabel: string
  tagClass: string
  payload: string
  proxy: string
  dotColor: string
  isNetwork: boolean
  isRuleSet: boolean
}

const RuleTableRow = memo(
  ({
    entry,
    unknownLabel,
    sourceRuleSet,
    sourceConfig,
  }: {
    entry: IndexedRule
    unknownLabel: string
    sourceRuleSet: string
    sourceConfig: string
  }) => (
    <tr>
      <td className="num" style={{ color: 'var(--text-label)' }}>
        {entry.order}
      </td>
      <td>
        <span className={entry.tagClass}>
          {entry.typeLabel === 'UNKNOWN' ? unknownLabel : entry.typeLabel}
        </span>
      </td>
      <th scope="row" title={entry.payload}>
        <span
          className={entry.isNetwork ? 'mono' : undefined}
          style={{ fontWeight: 500 }}
        >
          {entry.payload}
        </span>
      </th>
      <td>
        <span
          className="status-dot-label"
          style={{
            color: 'var(--text-primary)',
            fontWeight: 500,
          }}
        >
          <span className="dot" style={{ background: entry.dotColor }} />
          {entry.proxy || '--'}
        </span>
      </td>
      <td style={{ color: 'var(--text-label)', fontSize: 12 }}>
        {entry.isRuleSet ? sourceRuleSet : sourceConfig}
      </td>
    </tr>
  ),
)

export const Rules = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const { rules } = useRulesData()
  const { refreshRules, refreshRuleProviders } = useAppRefreshers()
  const pageVisible = useSkinPageVisible()
  const { searchState, match, onSearch } = usePageSearch('rules')
  const [query, setQuery] = useState(searchState.text)
  const deferredMatch = useDeferredValue(match)
  const [typeFilter, setTypeFilter] = useState('all')
  const [policyFilter, setPolicyFilter] = useState('all')
  const [typeSort, setTypeSort] = useState<'none' | 'asc' | 'desc'>('none')
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastRefreshRef = useRef(0)

  const updateSearch = useCallback(
    (next: SearchState) => {
      setQuery(next.text)
      onSearch(compileStringMatcher(next.text, next).matcher, next)
    },
    [onSearch],
  )

  useEffect(() => {
    if (!pageVisible) return
    const now = Date.now()
    if (rules.length > 0 && now - lastRefreshRef.current < REFRESH_THROTTLE_MS)
      return
    lastRefreshRef.current = now
    void Promise.all([refreshRules(), refreshRuleProviders()]).catch(
      console.error,
    )
  }, [pageVisible, refreshRuleProviders, refreshRules, rules.length])

  const { indexedRules, typeOptions, policyOptions } = useMemo(() => {
    const typesSeen = new Set<string>()
    const policiesSeen = new Set<string>()
    const indexed = new Array<IndexedRule>(rules.length)

    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i]
      const typeLabel = ruleTypeLabel(rule.type)
      const payload = typeof rule.type === 'string' ? rule.payload || '-' : '-'
      const proxy = rule.proxy ?? ''
      typesSeen.add(typeLabel)
      if (proxy) policiesSeen.add(proxy)
      indexed[i] = {
        order: i + 1,
        typeLabel,
        tagClass: tagClassForType(typeLabel),
        payload,
        proxy,
        dotColor: policyDot(proxy),
        isNetwork: typeLabel.startsWith('IP-') || typeLabel.includes('PORT'),
        isRuleSet: typeLabel === 'RULE-SET',
      }
    }

    return {
      indexedRules: indexed,
      typeOptions: Array.from(typesSeen).sort((a, b) => a.localeCompare(b)),
      policyOptions: Array.from(policiesSeen).sort((a, b) =>
        a.localeCompare(b),
      ),
    }
  }, [rules])

  const rows = useMemo(() => {
    const searching = searchState.text.trim() !== ''
    let filtered = indexedRules
    if (typeFilter !== 'all' || policyFilter !== 'all' || searching) {
      filtered = indexedRules.filter((entry) => {
        if (typeFilter !== 'all' && entry.typeLabel !== typeFilter) return false
        if (policyFilter !== 'all' && entry.proxy !== policyFilter) return false
        if (searching && !deferredMatch(entry.payload)) {
          if (!deferredMatch(entry.proxy) && !deferredMatch(entry.typeLabel)) {
            return false
          }
        }
        return true
      })
    }
    if (typeSort === 'none') return filtered
    const direction = typeSort === 'asc' ? 1 : -1
    return filtered
      .slice()
      .sort(
        (left, right) =>
          left.typeLabel.localeCompare(right.typeLabel) * direction,
      )
  }, [
    deferredMatch,
    indexedRules,
    policyFilter,
    searchState.text,
    typeFilter,
    typeSort,
  ])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  })
  const virtualRows = virtualizer.getVirtualItems()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0
  const paddingBottom =
    virtualRows.length > 0
      ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0

  const filtersActive =
    typeFilter !== 'all' ||
    policyFilter !== 'all' ||
    searchState.text.trim() !== ''
  const clearFilters = () => {
    setTypeFilter('all')
    setPolicyFilter('all')
    updateSearch({ ...searchState, text: '' })
  }
  const regexInvalid =
    searchState.useRegularExpression &&
    searchState.text.length > 0 &&
    !buildRegex(searchState.text, searchState.matchCase ? '' : 'i')

  return (
    <div className="content page-content-fill" style={{ paddingTop: 22 }}>
      <PageHeader
        title={text.rulesTitle}
        style={{ marginBlockEnd: 16 }}
        subtitle={text.rulesSubtitle}
        actions={<ProviderButton />}
      />
      <div className="table-card">
        <div className="table-toolbar">
          <div className="input-icon-wrap rule-search">
            <Icon name="search" />
            <input
              type="search"
              className="text-input text-input-sm"
              value={query}
              placeholder={text.rulesSearchPlaceholder}
              aria-label={text.rulesSearchPlaceholder}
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
          <select
            className="select-input select-input-sm"
            style={{
              inlineSize: 'auto',
              minInlineSize: 142,
              maxInlineSize: '100%',
              blockSize: 28,
            }}
            aria-label={text.colRuleType}
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
          >
            <option value="all">{text.ruleTypeAll}</option>
            {typeOptions.map((type) => (
              <option key={type} value={type}>
                {type === 'UNKNOWN' ? text.ruleTypeUnknown : type}
              </option>
            ))}
          </select>
          <select
            className="select-input select-input-sm"
            style={{ inlineSize: 132, blockSize: 28 }}
            aria-label={text.colRulePolicy}
            value={policyFilter}
            onChange={(event) => setPolicyFilter(event.target.value)}
          >
            <option value="all">{text.policyAll}</option>
            {policyOptions.map((policy) => (
              <option key={policy} value={policy}>
                {policy}
              </option>
            ))}
          </select>
          <div className="toolbar-spacer">
            <button
              type="button"
              className="text-btn"
              disabled={!filtersActive}
              onClick={clearFilters}
            >
              {text.resetFilters}
            </button>
            <span className="count-text">
              {rows.length === 1
                ? t('skin.common.ruleShownOne')
                : t('skin.common.ruleShown', { n: rows.length })}
            </span>
          </div>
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
            <table className="data-table" style={{ tableLayout: 'fixed' }}>
              <caption className="sr-only">{text.rulesSubtitle}</caption>
              <colgroup>
                <col style={{ width: 68 }} />
                <col style={{ width: 168 }} />
                <col />
                <col style={{ width: 160 }} />
                <col style={{ width: 110 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="num">
                    {text.colRuleIndex}
                  </th>
                  <th
                    scope="col"
                    aria-sort={
                      typeSort === 'none'
                        ? undefined
                        : typeSort === 'asc'
                          ? 'ascending'
                          : 'descending'
                    }
                  >
                    <button
                      type="button"
                      className="th-sort"
                      onClick={() =>
                        setTypeSort((previous) =>
                          previous === 'none'
                            ? 'asc'
                            : previous === 'asc'
                              ? 'desc'
                              : 'none',
                        )
                      }
                    >
                      {text.colRuleType}
                      <Icon name="sort" className="sort-icon" />
                    </button>
                  </th>
                  <th scope="col">{text.colRulePayload}</th>
                  <th scope="col">{text.colRulePolicy}</th>
                  <th scope="col">{text.colRuleSource}</th>
                </tr>
              </thead>
              <tbody>
                {paddingTop > 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      style={{ blockSize: paddingTop, padding: 0, border: 0 }}
                    />
                  </tr>
                ) : null}
                {virtualRows.map((virtualRow) => {
                  const entry = rows[virtualRow.index]
                  return (
                    <RuleTableRow
                      key={entry.order}
                      entry={entry}
                      unknownLabel={text.ruleTypeUnknown}
                      sourceRuleSet={text.ruleSourceRuleSet}
                      sourceConfig={text.ruleSourceConfig}
                    />
                  )
                })}
                {paddingBottom > 0 ? (
                  <tr>
                    <td
                      colSpan={5}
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
          </div>
          {rows.length === 0 ? (
            <div className="overlay-empty">
              <EmptyState
                icon="branch"
                title={text.noRuleMatch}
                desc={text.noRuleMatchDesc}
                action={
                  filtersActive ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={clearFilters}
                    >
                      {text.clearRuleFilters}
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
