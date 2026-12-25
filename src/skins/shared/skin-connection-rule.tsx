import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import {
  getConnectionRuleTargets,
  type ConnectionRuleKind,
} from '@/components/connection/connection-rule'
import {
  useConnectionRule,
  type ConnectionRuleTarget,
} from '@/components/connection/use-connection-rule'
import { useProfiles } from '@/hooks/use-profiles'

import type { ModalProps } from './native-modal'

export function SkinConnectionRuleButton({
  connection,
  className,
  onOpen,
}: {
  connection: IConnectionsItem
  className: string
  onOpen: (target: ConnectionRuleTarget) => void
}) {
  const { t } = useTranslation()
  const { current } = useProfiles()
  const targets = getConnectionRuleTargets(connection.metadata)
  const reason = !Object.values(targets).some(Boolean)
    ? t('connections.ruleDialog.noMetadata')
    : !current?.uid || !current.option?.rules
      ? t('connections.ruleDialog.noProfile')
      : ''
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!!reason}
        onClick={() => {
          if (current?.uid && current.option?.rules)
            onOpen({
              metadata: { ...connection.metadata },
              profileUid: current.uid,
              profileName: current.name || current.uid,
              rulesUid: current.option.rules,
            })
        }}
      >
        {t('connections.ruleDialog.entry')}
      </button>
      {reason && <small className="skin-hint">{reason}</small>}
    </>
  )
}

export function SkinConnectionRule({
  Modal,
  target,
  onClose,
}: {
  Modal: ComponentType<ModalProps>
  target: ConnectionRuleTarget
  onClose: () => void
}) {
  const { t } = useTranslation()
  const {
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
  } = useConnectionRule({ target, onClose })
  return (
    <Modal
      open
      title={t(
        modifying
          ? 'connections.ruleDialog.modifyTitle'
          : 'connections.ruleDialog.title',
      )}
      onClose={() => {
        if (!saving) onClose()
      }}
      footer={
        <>
          <button className="skin-button" disabled={saving} onClick={onClose}>
            {t('shared.actions.cancel')}
          </button>
          <button
            className="skin-button primary"
            disabled={
              blocked ||
              !condition ||
              invalidValue ||
              !policy ||
              unavailablePolicy
            }
            onClick={handleSave}
          >
            {t(
              modifying
                ? 'connections.ruleDialog.saveAndApply'
                : 'connections.ruleDialog.addAndApply',
            )}
          </button>
        </>
      }
    >
      <div className="skin-stack" aria-busy={loading || saving}>
        <label className="skin-field">
          {t('connections.ruleDialog.matchBy')}
          <select
            value={kind}
            disabled={blocked}
            onChange={(e) => changeKind(e.target.value as ConnectionRuleKind)}
          >
            {(['domain', 'process', 'source', 'destination'] as const).map(
              (k) => (
                <option key={k} disabled={!targets[k]} value={k}>
                  {kindLabels[k]}
                  {!targets[k]
                    ? ' · ' + t('connections.ruleDialog.unavailable')
                    : ''}
                </option>
              ),
            )}
          </select>
        </label>
        {kind === 'domain' && (
          <label className="skin-field">
            {t('connections.ruleDialog.domainScope')}
            <select
              value={scope}
              disabled={blocked}
              onChange={(e) => changeScope(e.target.value as typeof scope)}
            >
              <option value="DOMAIN">
                {t('connections.ruleDialog.exactDomain')}
              </option>
              <option value="DOMAIN-SUFFIX">
                {t('connections.ruleDialog.allSubdomains')}
              </option>
              {rootDomain &&
                rootDomain.toLowerCase() !==
                  targets.domain?.value.toLowerCase() && (
                  <option value="ROOT-DOMAIN">
                    {t('connections.ruleDialog.rootDomain', {
                      domain: rootDomain,
                    })}
                  </option>
                )}
            </select>
          </label>
        )}
        {kind === 'process' &&
          selected?.type === 'PROCESS-PATH' &&
          target.metadata.process?.trim() && (
            <label className="skin-field">
              {kindLabels.process}
              <input readOnly value={target.metadata.process} />
            </label>
          )}
        <label className="skin-field">
          {editingDomain || matchingRoot
            ? t('connections.ruleDialog.matchingDomain')
            : selected?.type === 'PROCESS-PATH'
              ? t('connections.ruleDialog.fullPath')
              : kindLabels[kind]}
          <input
            readOnly={!editingDomain && !editingIP}
            disabled={blocked}
            aria-invalid={invalidValue}
            value={matchingValue}
            onChange={(e) => changeInput(e.target.value)}
          />
        </label>
        {(editingDomain || matchingRoot) && (
          <small>
            {t('connections.ruleDialog.connectionHost', {
              host: targets.domain?.value,
            })}
          </small>
        )}
        {editingIP && (
          <small>
            {t(
              kind === 'source'
                ? 'connections.ruleDialog.sourceHint'
                : 'connections.ruleDialog.destinationHint',
            )}
          </small>
        )}
        {kind === 'process' && (
          <small>
            {t(
              selected?.type === 'PROCESS-PATH'
                ? 'connections.ruleDialog.processPathHint'
                : 'connections.ruleDialog.processNameHint',
            )}
          </small>
        )}
        {(invalidIP || invalidDomain) && (
          <span className="skin-error">
            {t(
              invalidIP
                ? 'connections.ruleDialog.invalidIp'
                : 'connections.ruleDialog.invalidDomain',
            )}
          </span>
        )}
        <label className="skin-field">
          {t('rules.modals.editor.form.labels.proxyPolicy')}
          <select
            disabled={blocked}
            value={policy ?? ''}
            onChange={(e) => setPolicy(e.target.value)}
          >
            <option value="" disabled>
              —
            </option>
            {unavailablePolicy && <option disabled>{policy}</option>}
            {policies.map((p) => (
              <option key={p} value={p}>
                {p === 'DIRECT'
                  ? t('proxies.components.enums.policies.DIRECT')
                  : p === 'REJECT'
                    ? t('proxies.components.enums.policies.REJECT')
                    : p}
              </option>
            ))}
          </select>
        </label>
        {unavailablePolicy && (
          <span className="skin-error">
            {t('connections.ruleDialog.policyUnavailable')}
          </span>
        )}
        {clashConfig && clashConfig.mode !== 'rule' && (
          <span>{t('connections.ruleDialog.ruleModeHint')}</span>
        )}
        {error && (
          <div role="alert" className="skin-error">
            {error}{' '}
            {rules === null && (
              <button className="skin-button" onClick={retry}>
                {t('shared.actions.retry')}
              </button>
            )}
          </div>
        )}
        <div className="skin-hint">
          {t(
            modifying
              ? 'connections.ruleDialog.editDestination'
              : 'connections.ruleDialog.destination',
            { name: target.profileName },
          )}
          <br />
          {t('connections.ruleDialog.newConnections')}
        </div>
      </div>
    </Modal>
  )
}
