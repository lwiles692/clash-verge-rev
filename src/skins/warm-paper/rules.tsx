import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Rule } from 'tauri-plugin-mihomo-api'

import { ProviderButton } from '@/components/rule/provider-button'
import { useVisibility } from '@/hooks/use-visibility'
import { useAppRefreshers, useRulesData } from '@/providers/app-data-context'

import { useWpText } from './i18n'
import { EmptyState, Icon, PageHeader } from './primitives'

const ROW_HEIGHT = 36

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

const rulePayloadText = (rule: Rule) =>
  typeof rule.type === 'string' ? rule.payload || '-' : '-'

export const Rules = () => {
  const text = useWpText()
  const { rules } = useRulesData()
  const { refreshRules, refreshRuleProviders } = useAppRefreshers()
  const pageVisible = useVisibility()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [policyFilter, setPolicyFilter] = useState('all')
  const [typeSort, setTypeSort] = useState<'none' | 'asc' | 'desc'>('none')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pageVisible) return
    void Promise.all([refreshRules(), refreshRuleProviders()]).catch(
      console.error,
    )
  }, [pageVisible, refreshRuleProviders, refreshRules])

  const typeOptions = useMemo(() => {
    const seen = new Set<string>()
    for (const rule of rules) {
      seen.add(ruleTypeLabel(rule.type))
    }
    return Array.from(seen).sort((left, right) => left.localeCompare(right))
  }, [rules])

  const policyOptions = useMemo(() => {
    const seen = new Set<string>()
    for (const rule of rules) {
      if (rule.proxy) seen.add(rule.proxy)
    }
    return Array.from(seen).sort((left, right) => left.localeCompare(right))
  }, [rules])

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const indexed = rules.map((rule, index) => ({
      rule,
      order: index + 1,
      typeLabel: ruleTypeLabel(rule.type),
    }))
    const filtered = indexed.filter((entry) => {
      if (typeFilter !== 'all' && entry.typeLabel !== typeFilter) return false
      if (policyFilter !== 'all' && entry.rule.proxy !== policyFilter)
        return false
      if (!keyword) return true
      return (
        rulePayloadText(entry.rule).toLowerCase().includes(keyword) ||
        entry.rule.proxy.toLowerCase().includes(keyword) ||
        entry.typeLabel.toLowerCase().includes(keyword)
      )
    })
    if (typeSort === 'none') return filtered
    const direction = typeSort === 'asc' ? 1 : -1
    return [...filtered].sort(
      (left, right) =>
        left.typeLabel.localeCompare(right.typeLabel) * direction,
    )
  }, [policyFilter, query, rules, typeFilter, typeSort])

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    measureElement: (element) => element.getBoundingClientRect().height,
    overscan: 14,
  })
  const virtualRows = virtualizer.getVirtualItems()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0
  const paddingBottom =
    virtualRows.length > 0
      ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0

  const filtersActive =
    typeFilter !== 'all' || policyFilter !== 'all' || query.trim() !== ''
  const clearFilters = () => {
    setTypeFilter('all')
    setPolicyFilter('all')
    setQuery('')
  }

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
          <div className="input-icon-wrap">
            <Icon name="search" />
            <input
              type="search"
              className="text-input text-input-sm"
              style={{ inlineSize: 214, blockSize: 30 }}
              value={query}
              placeholder={text.rulesSearchPlaceholder}
              aria-label={text.rulesSearchPlaceholder}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            className="select-input select-input-sm"
            style={{ inlineSize: 142, blockSize: 28 }}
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
              {text.ruleShownPrefix}
              {rows.length}
              {text.ruleShownSuffix}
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
                  const payload = rulePayloadText(entry.rule)
                  const isNetwork =
                    entry.typeLabel.startsWith('IP-') ||
                    entry.typeLabel.includes('PORT')
                  return (
                    <tr
                      key={`${entry.rule.index}-${virtualRow.index}`}
                      data-index={virtualRow.index}
                      ref={virtualizer.measureElement}
                    >
                      <td
                        className="num"
                        style={{ color: 'var(--text-label)' }}
                      >
                        {entry.order}
                      </td>
                      <td>
                        <span className={tagClassForType(entry.typeLabel)}>
                          {entry.typeLabel === 'UNKNOWN'
                            ? text.ruleTypeUnknown
                            : entry.typeLabel}
                        </span>
                      </td>
                      <th scope="row" title={payload}>
                        <span
                          className={isNetwork ? 'mono' : undefined}
                          style={{ fontWeight: 500 }}
                        >
                          {payload}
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
                          <span
                            className="dot"
                            style={{ background: policyDot(entry.rule.proxy) }}
                          />
                          {entry.rule.proxy || '--'}
                        </span>
                      </td>
                      <td
                        style={{
                          color: 'var(--text-label)',
                          fontSize: 12,
                        }}
                      >
                        {entry.typeLabel === 'RULE-SET'
                          ? text.ruleSourceRuleSet
                          : text.ruleSourceConfig}
                      </td>
                    </tr>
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
