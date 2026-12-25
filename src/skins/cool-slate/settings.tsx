import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LogLevel } from 'tauri-plugin-mihomo-api'

import type { DialogRef } from '@/components/base'
import { ClashPortViewer } from '@/components/setting/mods/clash-port-viewer'
import { ControllerViewer } from '@/components/setting/mods/controller-viewer'
import { HeaderConfiguration } from '@/components/setting/mods/external-controller-cors'
import { NetworkInterfaceViewer } from '@/components/setting/mods/network-interface-viewer'
import { SysproxyViewer } from '@/components/setting/mods/sysproxy-viewer'
import { TunViewer } from '@/components/setting/mods/tun-viewer'
import SettingClash from '@/components/setting/setting-clash'
import SettingVergeAdvanced from '@/components/setting/setting-verge-advanced'
import SettingVergeBasic from '@/components/setting/setting-verge-basic'
import type { SettingEntry } from '@/components/setting/settings-catalog'
import { SettingsSearchContext } from '@/components/setting/settings-search-context'
import { useSettingsSearch } from '@/components/setting/use-settings-search'
import { SkinCenterDialog } from '@/components/skin/skin-center-dialog'
import {
  isSkinUiPreset,
  PRESET_LABEL_KEYS,
} from '@/features/skin/theme-resolver'
import { useClash } from '@/hooks/use-clash'
import { useClashLog } from '@/hooks/use-clash-log'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useSkins } from '@/hooks/use-skins'
import { useSystemState } from '@/hooks/use-system-state'
import { useVerge } from '@/hooks/use-verge'
import { openAppDir, openLogsDir, restartCore } from '@/services/cmds'
import { languageOptions } from '@/services/i18n'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { ServiceViewer } from '@/skins/shared/service-viewer'
import { useOptimisticSystemProxy } from '@/skins/shared/use-optimistic-system-proxy'
import { openExternalUrl } from '@/utils/open-external-url'
import { version } from '@root/package.json'

import { CsIcon } from './icons'
import { CsModal, SurgeTopbar, SwitchButton } from './ui'

const LOG_LEVELS = ['debug', 'info', 'warning', 'error', 'silent'] as const

const onError = (error: unknown) => showNotice.error(error)

interface Expansion {
  open: boolean
  onToggle: () => void
}

const ExpandButton = ({ open, onToggle }: Expansion) => {
  const { t } = useTranslation()
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        padding: '0 20px 12px',
      }}
    >
      <button
        type="button"
        className="cs-action-link"
        aria-expanded={open}
        onClick={onToggle}
      >
        {open
          ? t('skin.coolSlate.hideMoreSettings')
          : t('skin.coolSlate.moreSettings')}
      </button>
    </div>
  )
}

const SettingsButton = ({
  title,
  onClick,
}: {
  title: string
  onClick: () => void
}) => (
  <button
    type="button"
    className="cs-tiny-btn cs-setting-button"
    title={title}
    aria-label={title}
    onClick={onClick}
  >
    <CsIcon name="settings" size={15} />
  </button>
)

const SystemSettingsCard = () => {
  const { t } = useTranslation()
  const proxyRef = useRef<DialogRef>(null)
  const tunRef = useRef<DialogRef>(null)
  const [serviceOpen, setServiceOpen] = useState(false)
  const { verge, patchVerge } = useVerge()
  const { enabled: systemProxyEnabled, toggleSystemProxy } =
    useOptimisticSystemProxy()
  const { isServiceMode, runningMode, isTunModeAvailable, runState } =
    useSystemState()
  const tunEnabled = verge?.enable_tun_mode ?? false

  const onToggleSystemProxy = (checked: boolean) => {
    if (checked && runningMode === 'NotRunning') {
      showNotice.info(t('skin.coolSlate.sysProxyCoreStopped'))
      return
    }
    void toggleSystemProxy(checked).catch(onError)
  }

  const onToggleTun = (checked: boolean) => {
    if (checked && !isTunModeAvailable) {
      showNotice.info(t('skin.coolSlate.tunNeedsService'))
      return
    }
    void patchVerge({ enable_tun_mode: checked }).catch(onError)
  }

  return (
    <section className="cs-panel">
      <SysproxyViewer ref={proxyRef} />
      <TunViewer ref={tunRef} />
      {serviceOpen && (
        <ServiceViewer Modal={CsModal} onClose={() => setServiceOpen(false)} />
      )}
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('skin.coolSlate.systemNetwork')}
        </span>
        <span
          className={`cs-status-badge ${runningMode === 'NotRunning' ? 'cs-warn' : 'cs-good'}`}
        >
          {runningMode === 'NotRunning'
            ? t('skin.common.coreStopped')
            : t('skin.common.coreRunning')}
        </span>
      </div>
      <div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.system.toggles.systemProxy"
        >
          <div>
            <div className="cs-set-label">
              {t('settings.sections.system.toggles.systemProxy')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.sysProxyHelp')}
            </div>
          </div>
          <div className="cs-setting-actions">
            <SettingsButton
              title={t('settings.modals.sysproxy.title')}
              onClick={() => proxyRef.current?.open()}
            />
            <SwitchButton
              checked={systemProxyEnabled}
              label={t('settings.sections.system.toggles.systemProxy')}
              onChange={onToggleSystemProxy}
            />
          </div>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.system.toggles.tunMode"
        >
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.tunVirtualInterface')}
            </div>
            <div className="cs-set-desc">
              {isTunModeAvailable
                ? t('skin.coolSlate.tunHelp')
                : t('skin.common.tunUnavailable')}
            </div>
          </div>
          <div className="cs-setting-actions">
            <SettingsButton
              title={t('settings.modals.tun.title')}
              onClick={() => tunRef.current?.open()}
            />
            <SwitchButton
              checked={tunEnabled}
              label={t('settings.sections.system.toggles.tunMode')}
              onChange={onToggleTun}
            />
          </div>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.systemServiceMode')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.serviceModeHelp')}
            </div>
          </div>
          <button
            type="button"
            data-setting-target={
              runState.serviceUsable ? 'service-uninstall' : undefined
            }
            aria-haspopup="dialog"
            title={t('skin.coolSlate.manageService')}
            onClick={() => setServiceOpen(true)}
            className={`cs-status-badge ${isServiceMode ? 'cs-good' : 'cs-neutral'}`}
          >
            {isServiceMode
              ? t('skin.coolSlate.serviceActive')
              : runningMode === 'Sidecar'
                ? t('skin.coolSlate.sidecarMode')
                : t('skin.coolSlate.inactive')}
          </button>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.system.fields.autoLaunch"
        >
          <div>
            <div className="cs-set-label">{t('skin.common.autoLaunch')}</div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.autoLaunchHint')}
            </div>
          </div>
          <SwitchButton
            checked={verge?.enable_auto_launch ?? false}
            label={t('skin.common.autoLaunch')}
            onChange={(checked) => {
              void patchVerge({ enable_auto_launch: checked }).catch(onError)
            }}
          />
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.system.fields.silentStart"
        >
          <div>
            <div className="cs-set-label">
              {t('settings.sections.system.fields.silentStart')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.silentStartHint')}
            </div>
          </div>
          <SwitchButton
            checked={verge?.enable_silent_start ?? false}
            label={t('settings.sections.system.fields.silentStart')}
            onChange={(checked) => {
              void patchVerge({ enable_silent_start: checked }).catch(onError)
            }}
          />
        </div>
      </div>
    </section>
  )
}

const ClashSettingsCard = (expansion: Expansion) => {
  const { t } = useTranslation()
  const portRef = useRef<DialogRef>(null)
  const networkRef = useRef<DialogRef>(null)
  const controllerRef = useRef<DialogRef>(null)
  const corsRef = useRef<DialogRef>(null)
  const { clash, patchClash, version: coreVersion } = useClash()
  const [, setClashLog] = useClashLog()
  const mixedPort = useDisplayedMixedPort()

  const logLevel =
    clash?.['log-level'] === 'warn'
      ? 'warning'
      : (clash?.['log-level'] ?? 'info')
  const externalController = clash?.['external-controller'] ?? ''

  const copy = (value: string) => {
    void navigator.clipboard
      .writeText(value)
      .then(() => showNotice.success(t('skin.coolSlate.copied'), 1500))
      .catch(onError)
  }

  const onLogLevelChange = async (next: string) => {
    try {
      await patchClash({ 'log-level': next })
      setClashLog((previous) => ({
        ...previous,
        logLevel: next.toUpperCase() as LogLevel,
      }))
    } catch (error) {
      showNotice.error(error)
    }
  }

  return (
    <section className="cs-panel">
      <ClashPortViewer ref={portRef} />
      <NetworkInterfaceViewer ref={networkRef} />
      <ControllerViewer ref={controllerRef} />
      <HeaderConfiguration ref={corsRef} />
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('skin.coolSlate.coreSection')}
        </span>
        <span className="cs-panel-meta cs-mono">{coreVersion}</span>
      </div>
      <div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.clash.form.fields.portConfig"
        >
          <div>
            <div className="cs-set-label">
              {t('home.components.clashInfo.fields.mixedPort')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.mixedPortHint')}
            </div>
          </div>
          <div className="cs-setting-actions">
            <button
              type="button"
              className="cs-set-val-btn"
              title={t('settings.sections.clash.form.fields.portConfig')}
              onClick={() => portRef.current?.open()}
            >
              <span>{mixedPort}</span>
            </button>
            <button
              type="button"
              className="cs-tiny-btn"
              onClick={() => copy(String(mixedPort))}
            >
              {t('skin.common.copy')}
            </button>
          </div>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.clash.form.fields.allowLan"
        >
          <div>
            <div className="cs-set-label">
              {t('settings.sections.clash.form.fields.allowLan')}
            </div>
            <div className="cs-set-desc">{t('skin.common.allowLanHelp')}</div>
          </div>
          <div className="cs-setting-actions">
            <SettingsButton
              title={t('settings.modals.networkInterface.title')}
              onClick={() => networkRef.current?.open()}
            />
            <SwitchButton
              checked={clash?.['allow-lan'] ?? false}
              label={t('settings.sections.clash.form.fields.allowLan')}
              onChange={(checked) => {
                void patchClash({ 'allow-lan': checked }).catch(onError)
              }}
            />
          </div>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.clash.form.fields.ipv6"
        >
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.ipv6Support')}
            </div>
            <div className="cs-set-desc">{t('skin.coolSlate.ipv6Help')}</div>
          </div>
          <SwitchButton
            checked={clash?.ipv6 ?? false}
            label={t('skin.coolSlate.ipv6')}
            onChange={(checked) => {
              void patchClash({ ipv6: checked }).catch(onError)
            }}
          />
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.clash.form.fields.external"
        >
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.externalController')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.externalControllerAddr')}
            </div>
          </div>
          <div className="cs-setting-actions">
            <button
              type="button"
              className="cs-set-val-btn"
              title={t('settings.sections.externalController.title')}
              onClick={() => controllerRef.current?.open()}
            >
              <span>{externalController || '--'}</span>
            </button>
            <SettingsButton
              title={t('settings.sections.externalCors.tooltips.open')}
              onClick={() => corsRef.current?.open()}
            />
            <button
              type="button"
              className="cs-tiny-btn"
              disabled={!externalController}
              onClick={() => copy(externalController)}
            >
              {t('skin.common.copy')}
            </button>
          </div>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.sections.clash.form.fields.logLevel"
        >
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.coreLogLevel')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.coreLogLevelHelp')}
            </div>
          </div>
          <select
            className="cs-set-select"
            value={logLevel}
            onChange={(event) => {
              void onLogLevelChange(event.target.value)
            }}
          >
            {LOG_LEVELS.map((level) => (
              <option key={level} value={level}>
                {t(`settings.sections.clash.form.options.logLevel.${level}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <ExpandButton {...expansion} />
      {expansion.open ? (
        <div className="cs-embedded-settings">
          <SettingClash
            hiddenTargets={[
              'allowLan',
              'ipv6',
              'logLevel',
              'portConfig',
              'external',
            ]}
            onError={onError}
          />
        </div>
      ) : null}
    </section>
  )
}

const AppearanceCard = (expansion: Expansion) => {
  const { t } = useTranslation()
  const { activeSkin } = useSkins()
  const skinName =
    activeSkin.builtin && isSkinUiPreset(activeSkin.id)
      ? t(PRESET_LABEL_KEYS[activeSkin.id])
      : activeSkin.name
  const skinRef = useRef<DialogRef>(null)
  const { verge, patchVerge } = useVerge()
  const themeMode = verge?.theme_mode ?? 'system'
  const language = verge?.language ?? 'en'

  return (
    <section className="cs-panel">
      <SkinCenterDialog ref={skinRef} />
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('skin.common.appearanceSection')}
        </span>
        <span className="cs-panel-meta">{skinName}</span>
      </div>
      <div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.components.verge.basic.fields.skinCenter"
        >
          <div>
            <div className="cs-set-label">
              {t('settings.components.verge.basic.fields.skinCenter')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.skinCenterHelp')}
            </div>
          </div>
          <button
            type="button"
            className="cs-primary-btn"
            onClick={() => skinRef.current?.open()}
          >
            {t('skin.common.openSkinCenter')}
          </button>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.components.verge.basic.fields.themeMode"
        >
          <div>
            <div className="cs-set-label">{t('skin.coolSlate.appearance')}</div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.themeModeHelp')}
            </div>
          </div>
          <div className="cs-segmented">
            {(['light', 'dark', 'system'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`cs-seg-btn${themeMode === mode ? ' cs-active' : ''}`}
                onClick={() => {
                  void patchVerge({ theme_mode: mode }).catch(onError)
                }}
              >
                {t(`settings.sections.appearance.${mode}`)}
              </button>
            ))}
          </div>
        </div>
        <div
          className="cs-inset-row"
          data-setting-target="settings.components.verge.basic.fields.language"
        >
          <div>
            <div className="cs-set-label">
              {t('settings.components.verge.basic.fields.language')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.languageHelp')}
            </div>
          </div>
          <select
            className="cs-set-select"
            value={language}
            onChange={(event) => {
              void patchVerge({ language: event.target.value }).catch(onError)
            }}
          >
            {languageOptions.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.autoLightweight')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.liteModeHelp')}
            </div>
          </div>
          <SwitchButton
            checked={verge?.enable_auto_light_weight_mode ?? false}
            label={t('skin.coolSlate.lightweightMode')}
            onChange={(checked) => {
              void patchVerge({
                enable_auto_light_weight_mode: checked,
              }).catch(onError)
            }}
          />
        </div>
      </div>
      <ExpandButton {...expansion} />
      {expansion.open ? (
        <div className="cs-embedded-settings">
          <SettingVergeBasic additionalOnly onError={onError} />
        </div>
      ) : null}
    </section>
  )
}

const AdvancedSettingsCard = (expansion: Expansion) => {
  const { t } = useTranslation()
  const [restarting, setRestarting] = useState(false)

  const runAction = async (action: () => Promise<unknown>) => {
    try {
      await action()
    } catch (error) {
      showNotice.error(error)
    }
  }

  return (
    <section className="cs-panel">
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {t('skin.coolSlate.dataMaintenance')}
        </span>
        <span className="cs-panel-meta cs-mono">v{version}</span>
      </div>
      <div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {t('skin.coolSlate.configLogDirs')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.openFoldersHint')}
            </div>
          </div>
          <div className="cs-toolbar-group">
            <button
              data-setting-target="settings.components.verge.advanced.fields.openConfDir"
              type="button"
              className="cs-ghost-btn"
              onClick={() => {
                void runAction(openAppDir)
              }}
            >
              {t('skin.coolSlate.configDir')}
            </button>
            <button
              data-setting-target="settings.components.verge.advanced.fields.openLogsDir"
              type="button"
              className="cs-ghost-btn"
              onClick={() => {
                void runAction(openLogsDir)
              }}
            >
              {t('skin.coolSlate.logDir')}
            </button>
          </div>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {t('proxies.page.empty.actions.restartCore')}
            </div>
            <div className="cs-set-desc">
              {t('skin.coolSlate.restartCoreHelp')}
            </div>
          </div>
          <button
            type="button"
            className="cs-ghost-btn cs-danger"
            disabled={restarting}
            onClick={() => {
              setRestarting(true)
              void runAction(async () => {
                try {
                  await mutate(() => restartCore(), {
                    id: 'restart-core',
                    errorNotice: false,
                  })
                } finally {
                  setRestarting(false)
                }
              })
            }}
          >
            {restarting
              ? t('skin.coolSlate.restarting')
              : t('proxies.page.empty.actions.restartCore')}
          </button>
        </div>
      </div>
      <ExpandButton {...expansion} />
      {expansion.open ? (
        <div className="cs-embedded-settings">
          <SettingVergeAdvanced hideDirectories />
        </div>
      ) : null}
    </section>
  )
}

export const Settings = () => {
  const { t } = useTranslation()
  const resultsId = useId()
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const expansion = (section: SettingEntry['section']) => ({
    open: !!expanded[section],
    onToggle: () =>
      setExpanded((prev) => ({ ...prev, [section]: !prev[section] })),
  })
  const search = useSettingsSearch('.cs-workspace', (section) => {
    if (!expanded[section])
      setExpanded((prev) => ({ ...prev, [section]: true }))
  })
  const hidden = search.searching && !search.showPage
  return (
    <SettingsSearchContext value={search.registry}>
      <div
        className="cs-page-fill cs-settings-page"
        ref={search.rootRef}
        onKeyDown={search.onRootKeyDown}
      >
        <SurgeTopbar
          title={t('skin.nav.settings')}
          meta={`v${version}`}
          monospace
        >
          <div className="cs-search-wrap cs-settings-search">
            <CsIcon name="search" />
            <input
              className="cs-search-input"
              type="text"
              role="combobox"
              autoComplete="off"
              aria-label={t('settings.search.placeholder')}
              placeholder={t('settings.search.placeholder')}
              aria-expanded={hidden}
              aria-controls={hidden ? resultsId : undefined}
              aria-activedescendant={
                hidden && search.results[search.selected]
                  ? resultsId + '-' + search.selected
                  : undefined
              }
              value={search.query}
              ref={search.inputRef}
              onChange={(event) => search.changeQuery(event.target.value)}
              onKeyDown={search.onInputKeyDown}
            />
            {search.searching && (
              <button
                type="button"
                className="cs-search-clear"
                aria-label={t('settings.search.clear')}
                onClick={() => {
                  search.changeQuery('')
                  search.inputRef.current?.focus()
                }}
              >
                ×
              </button>
            )}
          </div>
          {search.showPage && (
            <button
              className="cs-ghost-btn"
              type="button"
              onClick={search.restoreResults}
            >
              {t('settings.search.back')}
            </button>
          )}
          <button
            type="button"
            className="cs-ghost-btn"
            title={t('settings.page.actions.manual')}
            onClick={() => {
              void openExternalUrl(
                'https://clash-verge-rev.github.io/index.html',
              ).catch(onError)
            }}
          >
            <CsIcon name="file" size={13} />
            {t('settings.page.actions.manual')}
          </button>
          <button
            type="button"
            className="cs-ghost-btn"
            title={t('settings.page.actions.telegram')}
            onClick={() => {
              void openExternalUrl('https://t.me/clash_verge_re').catch(onError)
            }}
          >
            <CsIcon name="send" size={13} />
            Telegram
          </button>
          <button
            type="button"
            className="cs-ghost-btn"
            title={t('settings.page.actions.github')}
            onClick={() => {
              void openExternalUrl(
                'https://github.com/clash-verge-rev/clash-verge-rev',
              ).catch(onError)
            }}
          >
            GitHub
          </button>
        </SurgeTopbar>

        <div className="cs-workspace">
          {hidden && (
            <div
              className="cs-panel cs-search-results"
              role="listbox"
              id={resultsId}
              aria-label={t('settings.search.results')}
            >
              {search.results.length ? (
                search.results.map((entry, index) => (
                  <button
                    type="button"
                    className="cs-search-result"
                    key={entry.id}
                    id={resultsId + '-' + index}
                    role="option"
                    aria-selected={search.selected === index}
                    {...search.resultProps(entry, index)}
                  >
                    <span className="cs-set-label">{t(entry.name)}</span>
                    <span className="cs-set-desc">
                      {t(entry.section)} / {t(entry.path)}
                    </span>
                  </button>
                ))
              ) : (
                <div className="cs-empty">{t('settings.search.empty')}</div>
              )}
            </div>
          )}
          <div
            className="cs-settings-grid"
            style={{ display: hidden ? 'none' : undefined }}
          >
            <div className="cs-settings-col">
              <SystemSettingsCard />
              <ClashSettingsCard
                {...expansion('settings.sections.clash.title')}
              />
            </div>
            <div className="cs-settings-col">
              <AppearanceCard
                {...expansion('settings.components.verge.basic.title')}
              />
              <AdvancedSettingsCard
                {...expansion('settings.components.verge.advanced.title')}
              />
            </div>
          </div>
        </div>
      </div>
    </SettingsSearchContext>
  )
}
