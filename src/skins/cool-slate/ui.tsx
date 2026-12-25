import { memo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useSystemState } from '@/hooks/use-system-state'
import { useVerge } from '@/hooks/use-verge'
import { showNotice } from '@/services/notice-service'
import { formatLatency, getLatencyTone } from '@/skins/shared/format'
import type { LatencyTone } from '@/skins/shared/format'
import { NativeModal, type ModalProps } from '@/skins/shared/native-modal'
import { useOptimisticSystemProxy } from '@/skins/shared/use-optimistic-system-proxy'

import { CsIcon } from './icons'

const TONE_CLASS: Record<LatencyTone, string> = {
  good: 'cs-lat-good',
  fair: 'cs-lat-mid',
  poor: 'cs-lat-bad',
  bad: 'cs-lat-bad',
  untested: 'cs-lat-untested',
  testing: 'cs-lat-testing',
}

const notifyError = (error: unknown) => showNotice.error(error)

export const LatencyPill = memo(
  ({
    delayMs,
    testing = false,
    timeout,
    onTest,
  }: {
    delayMs: number
    testing?: boolean
    timeout?: number
    onTest?: () => void
  }) => {
    const { t } = useTranslation()
    const value = testing ? -2 : delayMs
    const tone = getLatencyTone(value, timeout)
    const className = `cs-latency ${TONE_CLASS[tone]}${testing ? ' cs-testing' : ''}`
    const labels = {
      timeout: t('shared.labels.timeout'),
      error: t('shared.feedback.errors.label'),
    }
    if (onTest) {
      return (
        <button
          type="button"
          className={`${className} cs-lat-button`}
          data-tauri-drag-region="false"
          onClick={(event) => {
            event.stopPropagation()
            onTest()
          }}
        >
          <span className="cs-lat-dot" />
          {formatLatency(value, timeout, labels)}
        </button>
      )
    }
    return (
      <span className={className}>
        <span className="cs-lat-dot" />
        {formatLatency(value, timeout, labels)}
      </span>
    )
  },
)

export const SurgeTopbar = ({
  title,
  meta,
  live = false,
  monospace = false,
  children,
}: {
  title: string
  meta?: string
  live?: boolean
  monospace?: boolean
  children?: ReactNode
}) => (
  <header className="cs-topbar" data-tauri-drag-region="true">
    <div className="cs-topbar-left" data-tauri-drag-region="true">
      <h1 className="cs-page-title" data-tauri-drag-region="true">
        {title}
      </h1>
      {meta ? (
        <span
          className={`cs-status-pill${live ? ' cs-live' : ''}${monospace ? ' cs-mono' : ''}`}
        >
          {meta}
        </span>
      ) : null}
    </div>
    {children ? (
      <div className="cs-topbar-controls" data-tauri-drag-region="false">
        {children}
      </div>
    ) : null}
  </header>
)

export const ModeSegmented = () => {
  const { t } = useTranslation()
  const { currentMode, isPending, onChangeMode } = useClashModeController()
  const modes = [
    { key: 'rule', label: t('home.components.clashMode.labels.rule') },
    { key: 'global', label: t('home.components.clashMode.labels.global') },
    { key: 'direct', label: t('home.components.clashMode.labels.direct') },
  ] as const
  return (
    <div className="cs-segmented">
      {modes.map((mode) => (
        <button
          key={mode.key}
          type="button"
          className={`cs-seg-btn${currentMode === mode.key ? ' cs-active' : ''}`}
          disabled={isPending}
          onClick={() => {
            void onChangeMode(mode.key).catch(notifyError)
          }}
        >
          {mode.label}
        </button>
      ))}
    </div>
  )
}

export const TopbarToggles = () => {
  const { t } = useTranslation()
  const { enabled: systemProxyEnabled, toggleSystemProxy } =
    useOptimisticSystemProxy()
  const { isTunModeAvailable, runningMode } = useSystemState()
  const { verge, patchVerge } = useVerge()
  const tunEnabled = verge?.enable_tun_mode ?? false

  const onToggleSystemProxy = () => {
    if (!systemProxyEnabled && runningMode === 'NotRunning') {
      showNotice.info(t('skin.coolSlate.sysProxyCoreStopped'))
      return
    }
    void toggleSystemProxy(!systemProxyEnabled).catch(notifyError)
  }

  const onToggleTun = () => {
    if (!tunEnabled && !isTunModeAvailable) {
      showNotice.info(t('skin.coolSlate.tunNeedsServiceDetail'))
      return
    }
    void patchVerge({ enable_tun_mode: !tunEnabled }).catch(notifyError)
  }

  return (
    <div className="cs-toggle-group">
      <button
        type="button"
        className={`cs-quick-toggle${systemProxyEnabled ? ' cs-on' : ''}`}
        onClick={onToggleSystemProxy}
      >
        <span>{t('settings.sections.system.toggles.systemProxy')}</span>
        <span className="cs-switch-track" />
      </button>
      <button
        type="button"
        className={`cs-quick-toggle${tunEnabled ? ' cs-on' : ''}`}
        onClick={onToggleTun}
      >
        <span>{t('settings.sections.system.toggles.tunMode')}</span>
        <span className="cs-switch-track" />
      </button>
    </div>
  )
}

export const SearchInput = ({
  value,
  onChange,
  placeholder,
  width = 240,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  width?: number
}) => (
  <div className="cs-search-wrap">
    <CsIcon name="search" />
    <input
      className="cs-search-input"
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      style={{ width }}
    />
  </div>
)

export const SwitchButton = ({
  checked,
  label,
  onChange,
}: {
  checked: boolean
  label: string
  onChange: (checked: boolean) => void
}) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={checked}
    className={`cs-switch-track${checked ? ' cs-on' : ''}`}
    onClick={() => onChange(!checked)}
  />
)

export const CsModal = (props: ModalProps) => (
  <NativeModal {...props} className="cs-modal" />
)
