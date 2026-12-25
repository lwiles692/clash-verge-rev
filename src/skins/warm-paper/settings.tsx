import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { DialogRef } from '@/components/base'
import { ClashPortViewer } from '@/components/setting/mods/clash-port-viewer'
import { NetworkInterfaceViewer } from '@/components/setting/mods/network-interface-viewer'
import { SysproxyViewer } from '@/components/setting/mods/sysproxy-viewer'
import { TunViewer } from '@/components/setting/mods/tun-viewer'
import SettingClash from '@/components/setting/setting-clash'
import SettingVergeAdvanced from '@/components/setting/setting-verge-advanced'
import SettingVergeBasic from '@/components/setting/setting-verge-basic'
import { SkinCenterDialog } from '@/components/skin/skin-center-dialog'
import { useClash, useClashInfo } from '@/hooks/use-clash'
import { useClashLog } from '@/hooks/use-clash-log'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useSystemState } from '@/hooks/use-system-state'
import { useVerge } from '@/hooks/use-verge'
import { saveProxyPorts, type ProxyPortSettings } from '@/services/cmds'
import { languageOptions } from '@/services/i18n'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { ServiceViewer } from '@/skins/shared/service-viewer'
import { useOptimisticSystemProxy } from '@/skins/shared/use-optimistic-system-proxy'

import { useWpText } from './i18n'
import { Icon, Modal, PageHeader } from './primitives'

type SettingsTab = 'general' | 'system' | 'appearance' | 'ports' | 'core'

const MIXED_PORT_MIN = 1024
const MIXED_PORT_MAX = 65535

const LOG_LEVELS = ['debug', 'info', 'warning', 'error', 'silent'] as const

const normalizeLogLevel = (value?: string | null) => {
  const level = (value ?? '').toLowerCase()
  if (level === 'warn') return 'warning'
  return LOG_LEVELS.includes(level as (typeof LOG_LEVELS)[number])
    ? level
    : 'info'
}

const readPortSettings = (
  verge: IVergeConfig | undefined,
  mixedPort: number,
): ProxyPortSettings => ({
  mixedPort,
  socks: {
    enabled: verge?.verge_socks_enabled ?? false,
    port: verge?.verge_socks_port ?? 7898,
  },
  http: {
    enabled: verge?.verge_http_enabled ?? false,
    port: verge?.verge_port ?? 7899,
  },
  redir: {
    enabled: verge?.verge_redir_enabled ?? false,
    port: verge?.verge_redir_port ?? 7895,
  },
  tproxy: {
    enabled: verge?.verge_tproxy_enabled ?? false,
    port: verge?.verge_tproxy_port ?? 7896,
  },
})

const parseMixedPort = (raw: string) => {
  const value = raw.trim()
  if (!/^\d+$/.test(value)) return null
  const port = Number.parseInt(value, 10)
  if (port < MIXED_PORT_MIN || port > MIXED_PORT_MAX) return null
  return port
}

const CollapsiblePanel = ({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) => {
  const [open, setOpen] = useState(false)
  return (
    <details
      className="details-block"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{label}</summary>
      {open ? <div className="details-body">{children}</div> : null}
    </details>
  )
}

export const Settings = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const proxyRef = useRef<DialogRef>(null)
  const tunRef = useRef<DialogRef>(null)
  const networkRef = useRef<DialogRef>(null)
  const portRef = useRef<DialogRef>(null)
  const [serviceOpen, setServiceOpen] = useState(false)
  const [tab, setTab] = useState<SettingsTab>('general')
  const skinRef = useRef<DialogRef>(null)

  const { verge, patchVerge } = useVerge()
  const { clash, patchClash } = useClash()
  const { clashInfo } = useClashInfo()
  const { runState, isTunModeAvailable } = useSystemState()
  const { enabled: systemProxyEnabled, toggleSystemProxy } =
    useOptimisticSystemProxy()
  const displayedMixedPort = useDisplayedMixedPort()
  const [clashLog, setClashLog] = useClashLog()

  const [mixedPortDraft, setMixedPortDraft] = useState<string | null>(null)
  const [portError, setPortError] = useState<{
    draft: string
    message: string
  } | null>(null)
  const [applyingPort, setApplyingPort] = useState(false)
  const savingPortRef = useRef(false)

  const {
    enable_auto_launch,
    enable_silent_start,
    auto_close_connection,
    theme_mode,
    language,
  } = verge ?? {}

  const configuredMixedPort =
    verge?.verge_mixed_port ?? clashInfo?.mixed_port ?? 7897
  const currentMixedPort = String(displayedMixedPort ?? configuredMixedPort)
  const mixedPortValue = mixedPortDraft ?? currentMixedPort
  const portDirty =
    mixedPortDraft !== null && mixedPortDraft !== currentMixedPort
  const mixedPortError =
    portError && portError.draft === (mixedPortDraft ?? '')
      ? portError.message
      : ''

  const onError = (error: unknown) => showNotice.error(error)

  const patchVergeValue = (patch: Partial<IVergeConfig>) => {
    patchVerge(patch).catch(onError)
  }

  const handleMixedPortApply = async () => {
    if (savingPortRef.current) return
    if (mixedPortDraft === null) return
    const draft = mixedPortDraft
    const submitted = draft.trim()
    const port = parseMixedPort(submitted)
    if (port === null) {
      setPortError({ draft, message: text.mixedPortInvalid })
      return
    }
    savingPortRef.current = true
    setPortError(null)
    setApplyingPort(true)
    try {
      const result = await mutate(
        () => saveProxyPorts(readPortSettings(verge, port)),
        { id: 'save-proxy-ports', errorNotice: false },
      )
      if (!result.ok) return
      const outcome = result.value
      if (outcome.status === 'conflict') {
        setPortError({ draft, message: `${text.portInUse} ${outcome.port}` })
        return
      }
      setMixedPortDraft((previous) =>
        previous?.trim() === submitted ? null : previous,
      )
      showNotice.success(text.portSaved, 2000)
    } catch (error) {
      onError(error)
    } finally {
      savingPortRef.current = false
      setApplyingPort(false)
    }
  }

  const logLevel = normalizeLogLevel(clash?.['log-level'] ?? clashLog.logLevel)

  const handleLogLevelChange = async (value: string) => {
    try {
      await patchClash({ 'log-level': value })
      setClashLog((previous) => ({
        ...previous,
        logLevel: value.toUpperCase() as LogLevel,
      }))
    } catch (error) {
      onError(error)
    }
  }

  const tabs: Array<{ key: SettingsTab; label: string }> = [
    { key: 'general', label: text.tabGeneral },
    { key: 'system', label: text.tabSystemProxy },
    { key: 'appearance', label: text.tabAppearance },
    { key: 'ports', label: text.tabPorts },
    { key: 'core', label: text.tabCoreAdvanced },
  ]

  const settingsButton = (title: string, onClick: () => void) => (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      <Icon name="sliders" />
    </button>
  )

  const toggleRow = (
    id: string,
    label: string,
    help: string,
    checked: boolean,
    onChange: (value: boolean) => void,
    options?: { disabled?: boolean; warn?: string; action?: ReactNode },
  ) => (
    <div className="setting-row">
      <div>
        <label className="setting-row-label" htmlFor={id}>
          {label}
        </label>
        <div className={`setting-row-help${options?.warn ? ' is-warn' : ''}`}>
          {options?.warn ?? help}
        </div>
      </div>
      <div className="setting-control">
        {options?.action}
        <input
          id={id}
          type="checkbox"
          className="switch-input"
          checked={checked}
          disabled={options?.disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      </div>
    </div>
  )

  return (
    <div
      className="content page-content-fill"
      style={{ paddingTop: 22, paddingBlockEnd: 20 }}
    >
      <PageHeader
        title={text.settingsTitle}
        style={{ marginBlockEnd: 14 }}
        subtitle={text.settingsSubtitle}
      />

      <div className="settings-top">
        <div
          className="settings-tablist"
          role="tablist"
          aria-label={text.settingsTitle}
        >
          {tabs.map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              className="settings-tab"
              aria-selected={tab === entry.key}
              onClick={() => setTab(entry.key)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <span className="count-text">{text.dirtyPortNote}</span>
      </div>

      <div className="settings-panels-wrap">
        {tab === 'general' ? (
          <div role="tabpanel">
            <div className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">{text.launchSection}</h2>
              </div>
              {toggleRow(
                'wp-auto-launch',
                text.autoLaunch,
                text.autoLaunchHelp,
                enable_auto_launch ?? false,
                (value) => patchVergeValue({ enable_auto_launch: value }),
              )}
              {toggleRow(
                'wp-silent-start',
                text.silentStart,
                text.silentStartHelp,
                enable_silent_start ?? false,
                (value) => patchVergeValue({ enable_silent_start: value }),
              )}
              {toggleRow(
                'wp-auto-close',
                text.autoCloseConnection,
                text.autoCloseConnectionHelp,
                auto_close_connection ?? false,
                (value) => patchVergeValue({ auto_close_connection: value }),
              )}
              <CollapsiblePanel label={text.fullSettingsBasic}>
                <SettingVergeBasic additionalOnly onError={onError} />
              </CollapsiblePanel>
            </div>
          </div>
        ) : null}

        {tab === 'system' ? (
          <div role="tabpanel">
            <div className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">{text.systemSection}</h2>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-haspopup="dialog"
                  onClick={() => setServiceOpen(true)}
                >
                  {t('home.components.systemInfo.badges.serviceMode')}
                </button>
              </div>
              {toggleRow(
                'wp-system-proxy',
                text.systemProxy,
                text.systemProxyHelp,
                systemProxyEnabled,
                (value) => {
                  toggleSystemProxy(value).catch(onError)
                },
                {
                  disabled: runState.mode === 'NotRunning',
                  action: settingsButton(
                    t('settings.modals.sysproxy.title'),
                    () => proxyRef.current?.open(),
                  ),
                },
              )}
              {toggleRow(
                'wp-tun-mode',
                text.tunMode,
                text.tunModeHelp,
                verge?.enable_tun_mode ?? false,
                (value) => patchVergeValue({ enable_tun_mode: value }),
                {
                  disabled: !isTunModeAvailable && !verge?.enable_tun_mode,
                  warn: isTunModeAvailable ? undefined : text.tunUnavailable,
                  action: settingsButton(t('settings.modals.tun.title'), () =>
                    tunRef.current?.open(),
                  ),
                },
              )}
              {toggleRow(
                'wp-allow-lan',
                text.allowLan,
                text.allowLanHelp,
                clash?.['allow-lan'] ?? false,
                (value) => {
                  patchClash({ 'allow-lan': value }).catch(onError)
                },
                {
                  action: settingsButton(
                    t('settings.modals.networkInterface.title'),
                    () => networkRef.current?.open(),
                  ),
                },
              )}
              <SysproxyViewer ref={proxyRef} />
              <TunViewer ref={tunRef} />
              <NetworkInterfaceViewer ref={networkRef} />
              {serviceOpen && (
                <ServiceViewer
                  Modal={Modal}
                  onClose={() => setServiceOpen(false)}
                />
              )}
            </div>
          </div>
        ) : null}

        {tab === 'appearance' ? (
          <div role="tabpanel">
            <div className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">{text.appearanceSection}</h2>
              </div>
              <div className="skin-center-card">
                <div className="skin-center-copy">
                  <div className="setting-row-label">{text.skinCenter}</div>
                  <div className="setting-row-help">{text.skinCenterDesc}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => skinRef.current?.open()}
                >
                  <Icon name="layers" />
                  {text.openSkinCenter}
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <label className="setting-row-label" htmlFor="wp-theme-mode">
                    {text.themeMode}
                  </label>
                  <div className="setting-row-help">
                    {text.settingsCustomSkinNote}
                  </div>
                </div>
                <div className="setting-control">
                  <select
                    id="wp-theme-mode"
                    className="select-input"
                    value={theme_mode ?? 'system'}
                    onChange={(event) =>
                      patchVergeValue({
                        theme_mode: event.target.value as
                          | 'system'
                          | 'light'
                          | 'dark',
                      })
                    }
                  >
                    <option value="system">{text.themeModeSystem}</option>
                    <option value="light">{text.themeModeLight}</option>
                    <option value="dark">{text.themeModeDark}</option>
                  </select>
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <label className="setting-row-label" htmlFor="wp-language">
                    {text.language}
                  </label>
                </div>
                <div className="setting-control">
                  <select
                    id="wp-language"
                    className="select-input"
                    value={language ?? 'zh'}
                    onChange={(event) =>
                      patchVergeValue({ language: event.target.value })
                    }
                  >
                    {languageOptions.map(({ code, label }) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <SkinCenterDialog ref={skinRef} />
          </div>
        ) : null}

        {tab === 'ports' ? (
          <div role="tabpanel">
            <div className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">{text.coreSection}</h2>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-haspopup="dialog"
                  onClick={() => portRef.current?.open()}
                >
                  {t('settings.sections.clash.form.fields.portConfig')}
                </button>
                <ClashPortViewer ref={portRef} />
              </div>
              <div className="setting-row" style={{ alignItems: 'start' }}>
                <div>
                  <label
                    className="setting-row-label"
                    htmlFor="wp-mixed-port"
                    style={{ marginBlockStart: 4 }}
                  >
                    {text.mixedPortLabel}
                  </label>
                  <div className="setting-row-help">{text.mixedPortHelp}</div>
                  <div
                    className="setting-row-help"
                    style={{ marginBlockStart: 4 }}
                  >
                    {text.mixedPortActive}
                    {currentMixedPort || '--'}
                  </div>
                </div>
                <div className="setting-control" style={{ display: 'block' }}>
                  <input
                    id="wp-mixed-port"
                    type="text"
                    inputMode="numeric"
                    className={`text-input mono${mixedPortError ? ' is-invalid' : ''}`}
                    value={mixedPortValue}
                    aria-invalid={!!mixedPortError}
                    onChange={(event) => {
                      setMixedPortDraft(event.target.value)
                      setPortError(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      void handleMixedPortApply()
                    }}
                  />
                  {mixedPortError ? (
                    <div className="field-error">
                      <Icon name="alert" />
                      <span>{mixedPortError}</span>
                    </div>
                  ) : null}
                </div>
              </div>
              <CollapsiblePanel label={text.fullSettingsClash}>
                <SettingClash
                  hiddenTargets={['allowLan', 'ipv6', 'logLevel', 'portConfig']}
                  onError={onError}
                />
              </CollapsiblePanel>
            </div>
          </div>
        ) : null}

        {tab === 'core' ? (
          <div role="tabpanel">
            <div className="form-section">
              <div className="form-section-head">
                <h2 className="form-section-title">{text.advancedSection}</h2>
              </div>
              {toggleRow(
                'wp-ipv6',
                text.ipv6,
                text.ipv6Help,
                clash?.ipv6 ?? false,
                (value) => {
                  patchClash({ ipv6: value }).catch(onError)
                },
              )}
              <div className="setting-row">
                <div>
                  <label className="setting-row-label" htmlFor="wp-log-level">
                    {text.logLevel}
                  </label>
                  <div className="setting-row-help">{text.logLevelHelp}</div>
                </div>
                <div className="setting-control">
                  <select
                    id="wp-log-level"
                    className="select-input"
                    value={logLevel}
                    onChange={(event) =>
                      void handleLogLevelChange(event.target.value)
                    }
                  >
                    {LOG_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {level === 'debug'
                          ? text.logLevelDebug
                          : level === 'warning'
                            ? text.logLevelWarning
                            : level === 'error'
                              ? text.logLevelError
                              : level === 'silent'
                                ? text.logLevelSilent
                                : text.logLevelInfo}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <CollapsiblePanel label={text.fullSettingsAdvanced}>
                <SettingVergeAdvanced />
              </CollapsiblePanel>
            </div>
          </div>
        ) : null}
      </div>

      {portDirty ? (
        <div className="dirty-bar">
          <span className="dirty-bar-text">{text.unsavedChanges}</span>
          <div className="dirty-bar-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={applyingPort}
              onClick={() => {
                setMixedPortDraft(null)
                setPortError(null)
              }}
            >
              {text.revert}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={applyingPort}
              onClick={() => void handleMixedPortApply()}
            >
              {text.apply}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
