import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { VirtualList } from '@/components/base'
import { ProviderButton } from '@/components/rule/provider-button'
import { useProviderUpdates } from '@/hooks/use-provider-updates'
import { useAppRefreshers, useRulesData } from '@/providers/app-data-context'
import { useSkinPageVisible } from '@/skins/shared/use-skin-active'

import { CsIcon } from './icons'
import {
  formatClockTime,
  formatCompactCount,
  ruleBucket,
  ruleTypeLabel,
  useSurgeChinese,
  useSurgeText,
} from './text'
import { SearchInput, SurgeTopbar } from './ui'

const REFRESH_THROTTLE_MS = 15_000

const behaviorZh = {
  Classical: '经典规则',
  Domain: '域名',
  IpCidr: 'IP 网段',
}

interface IndexedRule {
  lineNo: number
  label: string
  bucket: string
  payload: string
  proxy: string
  size: number
  searchKey: string
}

const RuleRow = memo(
  ({
    index,
    label,
    payload,
    proxy,
    size,
    zh,
  }: {
    index: number
    label: string
    payload: string
    proxy: string
    size: number
    zh: boolean
  }) => {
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
                <span className="cs-region-code">{zh ? '策略' : 'POL'}</span>
                {proxy || '--'}
              </>
            )}
          </span>
        </span>
        <span className="cs-rule-text cs-align-right">
          {size > 0
            ? zh
              ? `规则集 ${size.toLocaleString()} 条`
              : `${size.toLocaleString()} rules`
            : '--'}
        </span>
      </div>
    )
  },
)

export const Rules = () => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const pageVisible = useSkinPageVisible()
  const { rules, ruleProviders } = useRulesData()
  const { refreshRules, refreshRuleProviders } = useAppRefreshers()
  const { updating, updateAllProviders } = useProviderUpdates('rule', () =>
    Object.keys(ruleProviders),
  )
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [bucket, setBucket] = useState('all')
  const [policy, setPolicy] = useState('all')
  const lastRefreshRef = useRef(0)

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
        searchKey: `${label} ${rule.payload} ${rule.proxy}`.toLowerCase(),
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

  const filtered = useMemo(() => {
    const normalized = deferredQuery.trim().toLowerCase()
    if (activeBucket === 'all' && activePolicy === 'all' && !normalized) {
      return indexedRules
    }
    return indexedRules.filter((entry) => {
      if (activeBucket !== 'all' && entry.bucket !== activeBucket) return false
      if (activePolicy !== 'all' && entry.proxy !== activePolicy) return false
      if (normalized && !entry.searchKey.includes(normalized)) return false
      return true
    })
  }, [activeBucket, activePolicy, deferredQuery, indexedRules])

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
                  ? text(behaviorZh[provider.behavior], provider.behavior)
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
          <div className="cs-toolbar-group cs-rule-filters">
            <SearchInput
              value={query}
              onChange={setQuery}
              width={280}
              placeholder={text(
                '搜索域名、IP CIDR、进程或目标策略...',
                'Search domain, CIDR, process or policy...',
              )}
            />
            <select
              className="cs-set-select"
              aria-label={text('规则类型', 'Rule type')}
              value={activeBucket}
              onChange={(event) => setBucket(event.target.value)}
            >
              <option value="all">{text('全部类型', 'All types')}</option>
              {buckets.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select
              className="cs-set-select"
              aria-label={text('目标策略', 'Target policy')}
              value={activePolicy}
              onChange={(event) => setPolicy(event.target.value)}
            >
              <option value="all">{text('全部策略', 'All policies')}</option>
              {policies.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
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
            <span>{text('匹配条件', 'Payload')}</span>
            <span>{text('目标策略', 'Policy')}</span>
            <span className="cs-align-right">
              {text('来源 / 备注', 'Source')}
            </span>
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
                    zh={zh}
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
