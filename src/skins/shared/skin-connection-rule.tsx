import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  getConnectionRuleTargets,
  type ConnectionRuleKind,
} from '@/components/connection/connection-rule'
import {
  ConnectionRuleDialog,
  type ConnectionRuleTarget,
} from '@/components/connection/connection-rule-dialog'
import { useProfiles } from '@/hooks/use-profiles'

export const SkinConnectionRuleButton = ({
  connection,
  className,
  preferredKind = 'domain',
}: {
  connection: IConnectionsItem
  className: string
  preferredKind?: ConnectionRuleKind
}) => {
  const { t } = useTranslation()
  const { current } = useProfiles()
  const [target, setTarget] = useState<ConnectionRuleTarget | null>(null)
  const targets = getConnectionRuleTargets(connection.metadata)
  const canAddRule = Boolean(
    current?.uid &&
      current.option?.rules &&
      (targets.domain ||
        targets.process ||
        targets.source ||
        targets.destination),
  )

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!canAddRule}
        title={
          canAddRule
            ? t('connections.ruleDialog.entry')
            : t(
                targets.domain ||
                  targets.process ||
                  targets.source ||
                  targets.destination
                  ? 'connections.ruleDialog.noProfile'
                  : 'connections.ruleDialog.noMetadata',
              )
        }
        onClick={() => {
          if (!current?.uid || !current.option?.rules) return
          setTarget({
            metadata: { ...connection.metadata },
            profileUid: current.uid,
            profileName: current.name || current.uid,
            rulesUid: current.option.rules,
            preferredKind,
          })
        }}
      >
        {t('connections.ruleDialog.entry')}
      </button>
      {target ? (
        <ConnectionRuleDialog target={target} onClose={() => setTarget(null)} />
      ) : null}
    </>
  )
}
