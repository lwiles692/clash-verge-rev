import { useEffect, useMemo, useState } from 'react'

import { VirtualList } from '@/components/base'
import { ProviderButton } from '@/components/rule/provider-button'
import { useProviderUpdates } from '@/hooks/use-provider-updates'
import { useVisibility } from '@/hooks/use-visibility'
import { useAppRefreshers, useRulesData } from '@/providers/app-data-context'

import { CsIcon } from './icons'
import {
  formatClockTime,
  formatCompactCount,
  ruleBucket,
  ruleTypeLabel,
  useSurgeText,
} from './text'
import { SearchInput, SurgeTopbar } from './ui'

const RuleRow = ({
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
  const text = useSurgeText()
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
              <span className="cs-region-code">{text('策略', 'POL')}</span>
              {proxy || '--'}
            </>
          )}
        </span>
      </span>
      <span className="cs-rule-text cs-align-right">
        {size > 0
          ? text(
              `规则集 ${size.toLocaleString()} 条`,
              `${size.toLocaleString()} rules`,
            )
          : '--'}
      </span>
    </div>
  )
}

export const Rules = () => {
  const text = useSurgeText()
  const pageVisible = useVisibility()
  const { rules, ruleProviders } = useRulesData()
  const { refreshRules, refreshRuleProviders } = useAppRefreshers()
  const { updating, updateAllProviders } = useProviderUpdates('rule', () =>
    Object.keys(ruleProviders),
  )
  const [query, setQuery] = useState('')
  const [bucket, setBucket] = useState('all')
  const [policy, setPolicy] = useState('all')

  useEffect(() => {
    if (pageVisible) {
      Promise.all([refreshRules(), refreshRuleProviders()]).catch(console.error)
    }
  }, [refreshRules, refreshRuleProviders, pageVisible])

  const providers = useMemo(() => Object.values(ruleProviders), [ruleProviders])

  const buckets = useMemo(() => {
    const found = new Set<string>()
    for (const rule of rules) {
      found.add(ruleBucket(ruleTypeLabel(rule.type)))
    }
    return Array.from(found)
  }, [rules])

  const policies = useMemo(() => {
    const counts = new Map<string, number>()
    for (const rule of rules) {
      const name = rule.proxy
      if (!name) continue
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .map(([name]) => name)
  }, [rules])

  const activeBucket =
    bucket === 'all' || buckets.includes(bucket) ? bucket : 'all'
  const activePolicy =
    policy === 'all' || policies.includes(policy) ? policy : 'all'

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const result: Array<{
      lineNo: number
      label: string
      payload: string
      proxy: string
      size: number
    }> = []
    for (let index = 0; index < rules.length; index += 1) {
      const rule = rules[index]
      const label = ruleTypeLabel(rule.type)
      if (activeBucket !== 'all' && ruleBucket(label) !== activeBucket) continue
      if (activePolicy !== 'all' && rule.proxy !== activePolicy) continue
      if (normalized) {
        const haystack = `${label} ${rule.payload} ${rule.proxy}`.toLowerCase()
        if (!haystack.includes(normalized)) continue
      }
      result.push({
        lineNo: index + 1,
        label,
        payload: rule.payload,
        proxy: rule.proxy,
        size: rule.size ?? 0,
      })
    }
    return result
  }, [activeBucket, activePolicy, query, rules])

  const isUpdating = updating.size > 0

  return (
    <>
      <SurgeTopbar
        title={text('分流规则', 'Rules')}
        meta={text(
          `${rules.length.toLocaleString()} 条规则 · ${providers.length} 个外部规则集`,
          `${rules.length.toLocaleString()} rules · ${providers.length} rule providers`,
        )}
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
            ? text('更新中...', 'Updating...')
            : text('更新全部规则集', 'Update providers')}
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
                  ? provider.behavior
                  : provider.behavior.Unknown
              return (
                <div key={provider.name} className="cs-prov-card">
                  <div style={{ minWidth: 0 }}>
                    <div className="cs-prov-name">{provider.name}</div>
                    <div className="cs-prov-sub">
                      {provider.ruleCount.toLocaleString()}{' '}
                      {text('条', 'rules')} · {behavior} ·{' '}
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
          <div className="cs-toolbar-group">
            <SearchInput
              value={query}
              onChange={setQuery}
              width={280}
              placeholder={text(
                '搜索域名、IP CIDR、进程或目标策略...',
                'Search domain, CIDR, process or policy...',
              )}
            />
            <div className="cs-pill-strip">
              <button
                type="button"
                className={`cs-pill-tab${activeBucket === 'all' ? ' cs-active' : ''}`}
                onClick={() => setBucket('all')}
              >
                {text('全部', 'All')}
              </button>
              {buckets.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`cs-pill-tab${activeBucket === item ? ' cs-active' : ''}`}
                  onClick={() => setBucket(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="cs-pill-strip">
              <button
                type="button"
                className={`cs-pill-tab${activePolicy === 'all' ? ' cs-active' : ''}`}
                onClick={() => setPolicy('all')}
              >
                {text('全部策略', 'All policies')}
              </button>
              {policies.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`cs-pill-tab${activePolicy === name ? ' cs-active' : ''}`}
                  onClick={() => setPolicy(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <span className="cs-panel-meta cs-mono">
            {text(
              `${formatCompactCount(filtered.length)} 条命中 · 按自上而下顺序匹配`,
              `${formatCompactCount(filtered.length)} matches · top-down order`,
            )}
          </span>
        </div>

        <div className="cs-panel cs-panel--fill">
          <div className="cs-vhead cs-rule-cols">
            <span>#</span>
            <span>{text('规则类型', 'Type')}</span>
            <span>{text('匹配条件 (Payload)', 'Payload')}</span>
            <span>{text('目标策略', 'Policy')}</span>
            <span className="cs-align-right">
              {text('来源 / 备注', 'Source')}
            </span>
          </div>
          {filtered.length > 0 ? (
            <VirtualList
              count={filtered.length}
              estimateSize={36}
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
                {text('没有匹配的规则', 'No rules match the filter')}
              </span>
              <span>
                {rules.length === 0
                  ? text(
                      '内核尚未返回规则列表',
                      'The core has not returned rules yet',
                    )
                  : text(
                      `共 ${rules.length} 条规则，调整筛选条件后重试`,
                      `${rules.length} rules loaded, adjust the filter`,
                    )}
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
