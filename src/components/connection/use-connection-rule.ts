import { useLockFn } from 'ahooks'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  useClashConfigData,
  useProxiesData,
} from '@/providers/app-data-context'
import { getProfiles, readProfileFile, saveProfileFile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'

import {
  getConnectionIPRule,
  getConnectionRuleTargets,
  getConnectionRules,
  getConnectionRootDomain,
  isConnectionRuleDomain,
  findConnectionRule,
  saveConnectionRule,
  type ConnectionRuleKind,
} from './connection-rule'

export interface ConnectionRuleTarget {
  metadata: IConnectionsItem['metadata']
  profileUid: string
  profileName: string
  rulesUid: string
  preferredKind?: ConnectionRuleKind
}

type DomainScope = 'DOMAIN' | 'DOMAIN-SUFFIX' | 'ROOT-DOMAIN'

function getInitialKind(target: ConnectionRuleTarget) {
  const targets = getConnectionRuleTargets(target.metadata)
  return target.preferredKind && targets[target.preferredKind]
    ? target.preferredKind
    : ((['domain', 'process', 'source', 'destination'] as const).find(
        (kind) => targets[kind],
      ) ?? 'domain')
}

export function useConnectionRule({
  target,
  onClose,
}: {
  target: ConnectionRuleTarget
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { proxyView } = useProxiesData()
  const { clashConfig } = useClashConfigData()
  const targets = getConnectionRuleTargets(target.metadata)
  const [rootDomain, setRootDomain] = useState<string>()
  const [kind, setKind] = useState<ConnectionRuleKind>(() =>
    getInitialKind(target),
  )
  const [policy, setPolicy] = useState<string | null>(null)
  const [scope, setScope] = useState<DomainScope>('DOMAIN')
  const [matchingInput, setMatchingInput] = useState(
    () => targets[getInitialKind(target)]?.value ?? '',
  )
  const [rules, setRules] = useState<string[] | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const selected = targets[kind]
  const matchingRoot = kind === 'domain' && scope === 'ROOT-DOMAIN'
  const editingDomain = kind === 'domain' && scope === 'DOMAIN-SUFFIX'
  const editingIP = kind === 'source' || kind === 'destination'
  const matchingValue = matchingRoot
    ? (rootDomain ?? '')
    : editingDomain || editingIP
      ? matchingInput
      : (selected?.value ?? '')
  const invalidDomain =
    editingDomain &&
    !isConnectionRuleDomain(matchingInput, targets.domain?.value ?? '')
  const ipRule = editingIP
    ? getConnectionIPRule(matchingInput, kind === 'source')
    : undefined
  const invalidIP = editingIP && !ipRule
  const invalidValue = invalidDomain || invalidIP
  const condition = editingIP
    ? ipRule
    : selected
      ? {
          type:
            kind === 'domain' && scope !== 'DOMAIN'
              ? 'DOMAIN-SUFFIX'
              : selected.type,
          value: kind === 'domain' ? matchingValue.trim() : selected.value,
        }
      : undefined
  const existing =
    rules && condition && !invalidValue
      ? findConnectionRule(rules, condition)
      : undefined
  const modifying = Boolean(existing)
  const groups = proxyView
    ? proxyView.groups.length || !proxyView.global
      ? proxyView.groups
      : [proxyView.global]
    : []
  const policies = [
    ...new Set(['DIRECT', 'REJECT', ...groups.map((group) => group.name)]),
  ]

  const kindLabels = {
    domain: t('connections.ruleDialog.domain'),
    process: t('connections.components.fields.process'),
    source: t('connections.ruleDialog.sourceIp'),
    destination: t('connections.ruleDialog.destinationIp'),
  }

  const unavailablePolicy = Boolean(policy && !policies.includes(policy))
  const blocked = loading || saving || rules === null

  useEffect(() => {
    let cancelled = false
    const ruleTargets = getConnectionRuleTargets(target.metadata)
    Promise.all([
      readProfileFile(target.rulesUid),
      ruleTargets.domain
        ? getConnectionRootDomain(ruleTargets.domain.value)
        : undefined,
    ])
      .then(([content, root]) => {
        const loadedRules = getConnectionRules(content)
        const initialKind = getInitialKind(target)
        const selectedTarget = ruleTargets[initialKind]
        const initial = selectedTarget
          ? (findConnectionRule(loadedRules, selectedTarget) ??
            (initialKind === 'domain'
              ? findConnectionRule(loadedRules, {
                  ...selectedTarget,
                  type: 'DOMAIN-SUFFIX',
                })
              : undefined))
          : undefined
        if (cancelled) return
        setRootDomain(root)
        setRules(loadedRules)
        setPolicy(initial?.policy ?? null)
        setScope(initial?.type === 'DOMAIN-SUFFIX' ? 'DOMAIN-SUFFIX' : 'DOMAIN')
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [target, loadAttempt])

  const handleSave = useLockFn(async () => {
    if (
      blocked ||
      !condition ||
      invalidValue ||
      !policy ||
      !policies.includes(policy)
    )
      return
    if (/[\r\n,]/u.test(condition.value) || /[\r\n,]/u.test(policy)) {
      setError(t('connections.ruleDialog.unsupportedValue'))
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await mutate(
        async () => {
          const checkProfile = async () => {
            const profiles = await getProfiles()
            const current = profiles.items?.find(
              (item) => item.uid === profiles.current,
            )
            if (
              profiles.current !== target.profileUid ||
              current?.option?.rules !== target.rulesUid
            ) {
              throw new Error(t('connections.ruleDialog.profileChanged'))
            }
          }
          await checkProfile()
          const content = await readProfileFile(target.rulesUid)
          const updated = saveConnectionRule(content, condition, policy)
          await checkProfile()
          return saveProfileFile(target.rulesUid, updated)
        },
        { id: `save-profile-file:${target.rulesUid}`, errorNotice: false },
      )
      if (!result.ok || !result.value) {
        setError(t('connections.ruleDialog.applyFailed'))
        return
      }
      showNotice.success('connections.ruleDialog.saved')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  })

  const changeKind = (next: ConnectionRuleKind) => {
    const nextTarget = targets[next]
    const rule =
      rules && nextTarget
        ? (findConnectionRule(rules, nextTarget) ??
          (next === 'domain'
            ? findConnectionRule(rules, {
                ...nextTarget,
                type: 'DOMAIN-SUFFIX',
              })
            : undefined))
        : undefined
    setMatchingInput(nextTarget?.value ?? '')
    setKind(next)
    setPolicy(rule?.policy ?? null)
    setScope(rule?.type === 'DOMAIN-SUFFIX' ? 'DOMAIN-SUFFIX' : 'DOMAIN')
  }
  const changeInput = (value: string) => {
    setMatchingInput(value)
    const nextCondition = editingIP
      ? getConnectionIPRule(value, kind === 'source')
      : isConnectionRuleDomain(value, targets.domain?.value ?? '')
        ? { type: 'DOMAIN-SUFFIX', value: value.trim() }
        : undefined
    const match =
      rules && nextCondition
        ? findConnectionRule(rules, nextCondition)
        : undefined
    if (match) setPolicy(match.policy)
  }
  const changeScope = (nextScope: DomainScope) => {
    setScope(nextScope)
    setMatchingInput(targets.domain?.value ?? '')
    const match =
      rules && targets.domain
        ? findConnectionRule(rules, {
            type: nextScope === 'DOMAIN' ? 'DOMAIN' : 'DOMAIN-SUFFIX',
            value:
              nextScope === 'ROOT-DOMAIN'
                ? (rootDomain ?? '')
                : targets.domain.value,
          })
        : undefined
    setPolicy(match?.policy ?? null)
  }
  const retry = () => {
    setLoading(true)
    setError('')
    setLoadAttempt((attempt) => attempt + 1)
  }
  return {
    clashConfig,
    targets,
    rootDomain,
    kind,
    policy,
    setPolicy,
    scope,
    rules,
    loading,
    saving,
    error,
    selected,
    matchingRoot,
    editingDomain,
    editingIP,
    matchingValue,
    invalidDomain,
    invalidIP,
    invalidValue,
    condition,
    modifying,
    policies,
    kindLabels,
    unavailablePolicy,
    blocked,
    handleSave,
    changeKind,
    changeInput,
    changeScope,
    retry,
  }
}
