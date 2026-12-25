import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from '@mui/material'
import { useTranslation } from 'react-i18next'

import type { ConnectionRuleKind } from './connection-rule'
import {
  useConnectionRule,
  type ConnectionRuleTarget,
} from './use-connection-rule'
export type { ConnectionRuleTarget } from './use-connection-rule'
type DomainScope = ReturnType<typeof useConnectionRule>['scope']
export function ConnectionRuleDialog({
  target,
  onClose,
}: {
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
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {t(
          modifying
            ? 'connections.ruleDialog.modifyTitle'
            : 'connections.ruleDialog.title',
        )}
      </DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <TextField
            select
            fullWidth
            size="small"
            label={t('connections.ruleDialog.matchBy')}
            value={kind}
            disabled={blocked}
            onChange={(event) => {
              changeKind(event.target.value as ConnectionRuleKind)
            }}
          >
            {(['domain', 'process', 'source', 'destination'] as const).map(
              (option) => (
                <MenuItem
                  key={option}
                  value={option}
                  disabled={!targets[option]}
                >
                  {kindLabels[option]}
                  {!targets[option] &&
                    ` · ${t('connections.ruleDialog.unavailable')}`}
                </MenuItem>
              ),
            )}
          </TextField>
          {kind === 'process' ? (
            <>
              {target.metadata.process?.trim() && (
                <TextField
                  fullWidth
                  size="small"
                  label={kindLabels.process}
                  value={target.metadata.process}
                  slotProps={{
                    input: { readOnly: true },
                    htmlInput: { title: target.metadata.process },
                  }}
                />
              )}
              {selected?.type === 'PROCESS-PATH' && (
                <TextField
                  fullWidth
                  size="small"
                  label={t('connections.ruleDialog.fullPath')}
                  value={selected.value}
                  slotProps={{
                    input: { readOnly: true },
                    htmlInput: { title: selected.value },
                  }}
                />
              )}
            </>
          ) : (
            <TextField
              fullWidth
              size="small"
              label={
                editingDomain || matchingRoot
                  ? t('connections.ruleDialog.matchingDomain')
                  : kindLabels[kind]
              }
              value={matchingValue}
              disabled={(editingDomain || editingIP) && blocked}
              onChange={(event) => {
                changeInput(event.target.value)
              }}
              error={invalidValue}
              helperText={
                editingDomain || matchingRoot ? (
                  <>
                    {t('connections.ruleDialog.connectionHost', {
                      host: targets.domain?.value,
                    })}
                    {invalidDomain && (
                      <>
                        <br />
                        {t('connections.ruleDialog.invalidDomain')}
                      </>
                    )}
                  </>
                ) : invalidIP ? (
                  t('connections.ruleDialog.invalidIp')
                ) : undefined
              }
              slotProps={{
                input: { readOnly: !editingDomain && !editingIP },
                htmlInput: {
                  title: condition?.value,
                },
              }}
            />
          )}
        </Box>
        {kind === 'domain' && (
          <RadioGroup
            row
            aria-label={t('connections.ruleDialog.domainScope')}
            value={scope}
            onChange={(_, value) => {
              changeScope(value as DomainScope)
            }}
            sx={{ mt: 0.5 }}
          >
            <FormControlLabel
              value="DOMAIN"
              control={<Radio size="small" />}
              disabled={blocked}
              label={t('connections.ruleDialog.exactDomain')}
            />
            <FormControlLabel
              value="DOMAIN-SUFFIX"
              control={<Radio size="small" />}
              disabled={blocked}
              label={t('connections.ruleDialog.allSubdomains')}
            />
            {rootDomain &&
              rootDomain.toLowerCase() !==
                targets.domain?.value.toLowerCase() && (
                <FormControlLabel
                  value="ROOT-DOMAIN"
                  control={<Radio size="small" />}
                  disabled={blocked}
                  label={t('connections.ruleDialog.rootDomain', {
                    domain: rootDomain,
                  })}
                />
              )}
          </RadioGroup>
        )}
        {(kind === 'source' || kind === 'destination') && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {t(
              kind === 'source'
                ? 'connections.ruleDialog.sourceHint'
                : 'connections.ruleDialog.destinationHint',
            )}
          </Typography>
        )}
        {kind === 'process' && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {selected?.type === 'PROCESS-PATH'
              ? t('connections.ruleDialog.processPathHint')
              : t('connections.ruleDialog.processNameHint')}
          </Typography>
        )}
        <Autocomplete
          size="small"
          options={
            unavailablePolicy && policy ? [policy, ...policies] : policies
          }
          getOptionLabel={(value) =>
            value === 'DIRECT'
              ? t('proxies.components.enums.policies.DIRECT')
              : value === 'REJECT'
                ? t('proxies.components.enums.policies.REJECT')
                : value
          }
          getOptionDisabled={(value) => !policies.includes(value)}
          value={policy}
          onChange={(_, value) => setPolicy(value)}
          disabled={blocked}
          loading={loading}
          renderInput={(params) => (
            <TextField
              {...params}
              label={t('rules.modals.editor.form.labels.proxyPolicy')}
              margin="normal"
              error={unavailablePolicy}
              helperText={
                unavailablePolicy
                  ? t('connections.ruleDialog.policyUnavailable')
                  : undefined
              }
            />
          )}
        />
        {clashConfig && clashConfig.mode !== 'rule' && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {t('connections.ruleDialog.ruleModeHint')}
          </Alert>
        )}
        {error && (
          <Box sx={{ mt: 2 }}>
            <Alert severity="error">
              {error}
              {rules === null && (
                <Button onClick={retry}>{t('shared.actions.retry')}</Button>
              )}
            </Alert>
          </Box>
        )}
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 2, overflowWrap: 'anywhere' }}
        >
          {t(
            modifying
              ? 'connections.ruleDialog.editDestination'
              : 'connections.ruleDialog.destination',
            {
              name: target.profileName,
            },
          )}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block' }}
        >
          {t('connections.ruleDialog.newConnections')}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>
          {t('shared.actions.cancel')}
        </Button>
        <Button
          variant="contained"
          loading={saving}
          disabled={
            blocked ||
            !condition ||
            invalidValue ||
            !policy ||
            !policies.includes(policy)
          }
          onClick={handleSave}
        >
          {t(
            modifying
              ? 'connections.ruleDialog.saveAndApply'
              : 'connections.ruleDialog.addAndApply',
          )}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
