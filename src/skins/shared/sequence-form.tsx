import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { rules } from '@/components/profile/rule-types'

import { groupTypeZh } from './labels'
import {
  parseProxyLines,
  type Entry,
  type SequenceData,
  type SequenceKind,
} from './sequence-data'

function GroupFields({
  policies,
  data,
}: {
  policies: string[]
  data: SequenceData
}) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  return (
    <>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.type')}
        <select name="type">
          {['select', 'url-test', 'fallback', 'load-balance', 'relay'].map(
            (value) => (
              <option key={value} value={value}>
                {zh ? groupTypeZh(value) : value}
              </option>
            ),
          )}
        </select>
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.name')}
        <input name="name" required />
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.proxies')}
        <select multiple name="proxies">
          {policies.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.provider')}
        <select multiple name="use">
          {data.providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.healthCheckUrl')}
        <input name="url" type="url" />
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.interval')}
        <input name="interval" type="number" min="0" />
      </label>
      <label className="skin-field">
        {t('shared.labels.timeout')}
        <input name="timeout" type="number" min="0" />
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.maxFailedTimes')}
        <input name="max-failed-times" type="number" min="0" />
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.filter')}
        <input name="filter" />
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.excludeFilter')}
        <input name="exclude-filter" />
      </label>
      <label className="skin-field">
        {t('profiles.modals.groupsEditor.fields.interfaceName')}
        <select name="interface-name">
          <option value="">—</option>
          {data.interfaces.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </label>
      <div className="skin-row">
        <label className="skin-check">
          <input type="checkbox" name="lazy" defaultChecked />
          {t('profiles.modals.groupsEditor.toggles.lazy')}
        </label>
        <label className="skin-check">
          <input type="checkbox" name="include-all" />
          {t('profiles.modals.groupsEditor.fields.includeAll')}
        </label>
      </div>
    </>
  )
}

function field(form: FormData, key: string) {
  const raw = form.get(key)
  return typeof raw === 'string' ? raw.trim() : ''
}

function groupFrom(form: FormData): IProxyGroupConfig {
  const value = (key: string) => field(form, key)
  const number = (key: string) => (value(key) ? Number(value(key)) : undefined)
  const list = (key: string) =>
    form.has(key) ? form.getAll(key).map(String) : undefined
  return {
    name: value('name'),
    type: value('type') as IProxyGroupConfig['type'],
    proxies: list('proxies'),
    use: list('use'),
    url: value('url') || undefined,
    interval: number('interval'),
    timeout: number('timeout'),
    'max-failed-times': number('max-failed-times'),
    filter: value('filter') || undefined,
    'exclude-filter': value('exclude-filter') || undefined,
    'interface-name': value('interface-name') || undefined,
    lazy: form.has('lazy'),
    'include-all': form.has('include-all'),
  }
}

export function SequenceForm({
  kind,
  data,
  existing,
  onAdd,
}: {
  kind: SequenceKind
  data: SequenceData
  existing: Set<string>
  onAdd: (side: 'prepend' | 'append', items: Entry[]) => void
}) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const [rule, setRule] = useState(rules[0])
  const ruleSetsId = useId()
  const [error, setError] = useState('')
  const policies =
    kind === 'groups'
      ? [...new Set([...data.policies, ...existing])]
      : data.policies
  const sub = rule.name === 'SUB-RULE'
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const side =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ===
      'append'
        ? 'append'
        : 'prepend'
    setError('')
    let additions: Entry[]
    if (kind === 'rules') {
      const condition = field(form, 'condition')
      const policy = field(form, 'policy')
      if (rule.required !== false && !condition) {
        setError(t('rules.modals.editor.form.validation.conditionRequired'))
        return
      }
      if (
        !policy ||
        policy.includes(',') ||
        (rule.validator && !rule.validator(condition)) ||
        (condition.includes(',') &&
          !['AND', 'OR', 'NOT', 'SUB-RULE'].includes(rule.name))
      ) {
        setError(t('rules.modals.editor.form.validation.invalidRule'))
        return
      }
      additions = [
        [
          rule.name,
          condition,
          policy,
          form.has('no-resolve') ? 'no-resolve' : '',
        ]
          .filter(Boolean)
          .join(','),
      ]
    } else if (kind === 'groups') {
      const group = groupFrom(form)
      if (!group.name) {
        setError(t('profiles.modals.groupsEditor.errors.nameRequired'))
        return
      }
      if (policies.includes(group.name)) {
        setError(t('profiles.modals.groupsEditor.errors.nameExists'))
        return
      }
      additions = [group]
    } else {
      try {
        additions = parseProxyLines(field(form, 'uris'))
      } catch {
        setError(zh ? '代理链接无效' : 'Invalid proxy URI')
        return
      }
    }
    if (!additions.length) {
      setError(zh ? '代理链接无效' : 'Invalid proxy URI')
      return
    }
    onAdd(side, additions)
    if (kind !== 'rules') event.currentTarget.reset()
  }
  const prepend =
    kind === 'rules'
      ? 'rules.modals.editor.form.actions.prependRule'
      : kind === 'groups'
        ? 'profiles.modals.groupsEditor.actions.prepend'
        : 'profiles.modals.proxiesEditor.actions.prepend'
  const append =
    kind === 'rules'
      ? 'rules.modals.editor.form.actions.appendRule'
      : kind === 'groups'
        ? 'profiles.modals.groupsEditor.actions.append'
        : 'profiles.modals.proxiesEditor.actions.append'
  return (
    <form className="skin-stack" onSubmit={submit}>
      {kind === 'proxies' ? (
        <label className="skin-field">
          {t('profiles.modals.proxiesEditor.placeholders.multiUri')}
          <textarea name="uris" required rows={4} />
        </label>
      ) : (
        <div className="skin-fields">
          {kind === 'groups' ? (
            <GroupFields policies={policies} data={data} />
          ) : (
            <>
              <label className="skin-field">
                {t('rules.modals.editor.form.labels.type')}
                <select
                  value={rule.name}
                  onChange={(e) => setRule(rules[e.target.selectedIndex])}
                >
                  {rules.map((r) => (
                    <option key={r.name}>{r.name}</option>
                  ))}
                </select>
              </label>
              {rule.required !== false && (
                <label className="skin-field">
                  {t('rules.modals.editor.form.labels.content')}
                  <input
                    key={rule.name}
                    name="condition"
                    placeholder={rule.example}
                    list={rule.name === 'RULE-SET' ? ruleSetsId : undefined}
                  />
                  {rule.name === 'RULE-SET' && (
                    <datalist id={ruleSetsId}>
                      {data.ruleSets.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  )}
                </label>
              )}
              <label className="skin-field">
                {sub
                  ? 'SUB-RULE'
                  : t('rules.modals.editor.form.labels.proxyPolicy')}
                <select key={String(sub)} name="policy">
                  {(sub ? data.subRules : policies).map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              {rule.noResolve && (
                <label className="skin-check">
                  <input name="no-resolve" type="checkbox" />
                  {t('rules.modals.editor.form.toggles.noResolve')}
                </label>
              )}
            </>
          )}
        </div>
      )}
      <div className="skin-row">
        <button className="skin-button" type="submit" value="prepend">
          ↑ {t(prepend)}
        </button>
        <button className="skin-button" type="submit" value="append">
          ↓ {t(append)}
        </button>
        {error && (
          <span className="skin-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </form>
  )
}
