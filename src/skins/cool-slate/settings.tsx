import { useRef, useState } from 'react'
import type { LogLevel } from 'tauri-plugin-mihomo-api'

import type { DialogRef } from '@/components/base'
import SettingClash from '@/components/setting/setting-clash'
import SettingSystem from '@/components/setting/setting-system'
import SettingVergeAdvanced from '@/components/setting/setting-verge-advanced'
import SettingVergeBasic from '@/components/setting/setting-verge-basic'
import { SettingsSearch } from '@/components/setting/settings-search'
import { SkinCenterDialog } from '@/components/skin/skin-center-dialog'
import { useClash } from '@/hooks/use-clash'
import { useClashLog } from '@/hooks/use-clash-log'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useSystemProxyState } from '@/hooks/use-system-proxy-state'
import { useSystemState } from '@/hooks/use-system-state'
import { useVerge } from '@/hooks/use-verge'
import { openAppDir, openLogsDir, restartCore } from '@/services/cmds'
import { supportedLanguages } from '@/services/i18n'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { openExternalUrl } from '@/utils/open-external-url'
import { version } from '@root/package.json'

import { CsIcon } from './icons'
import { useSurgeText } from './text'
import { SurgeTopbar, SwitchButton } from './ui'

const LOG_LEVELS = ['debug', 'info', 'warning', 'error', 'silent'] as const

const onError = (error: unknown) => showNotice.error(error)

const ExpandButton = ({
  open,
  onToggle,
}: {
  open: boolean
  onToggle: () => void
}) => {
  const text = useSurgeText()
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        padding: '0 20px 12px',
      }}
    >
      <button type="button" className="cs-action-link" onClick={onToggle}>
        {open
          ? text('收起完整设置', 'Hide full settings')
          : text('展开完整设置', 'Show full settings')}
      </button>
    </div>
  )
}

const SystemSettingsCard = () => {
  const text = useSurgeText()
  const [expanded, setExpanded] = useState(false)
  const { verge, patchVerge } = useVerge()
  const { indicator: systemProxyEnabled, toggleSystemProxy } =
    useSystemProxyState()
  const { isServiceMode, runningMode, isTunModeAvailable } = useSystemState()
  const tunEnabled = verge?.enable_tun_mode ?? false

  const onToggleSystemProxy = (checked: boolean) => {
    if (checked && runningMode === 'NotRunning') {
      showNotice.info(
        text(
          '内核尚未运行，无法开启系统代理',
          'The core is not running, system proxy cannot be enabled',
        ),
      )
      return
    }
    void toggleSystemProxy(checked).catch(onError)
  }

  const onToggleTun = (checked: boolean) => {
    if (checked && !isTunModeAvailable) {
      showNotice.info(
        text(
          'TUN 模式需要系统服务或管理员权限',
          'TUN mode requires the system service or admin rights',
        ),
      )
      return
    }
    void patchVerge({ enable_tun_mode: checked }).catch(onError)
  }

  return (
    <section className="cs-panel">
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {text('系统与网络接管', 'System & network')}
        </span>
        <span
          className={`cs-status-badge ${
            isServiceMode
              ? 'cs-good'
              : runningMode === 'NotRunning'
                ? 'cs-warn'
                : 'cs-neutral'
          }`}
        >
          {isServiceMode
            ? text('服务模式正常', 'Service active')
            : runningMode === 'NotRunning'
              ? text('内核未运行', 'Core stopped')
              : text('内核运行中', 'Core running')}
        </span>
      </div>
      <div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('系统代理', 'System proxy')}
            </div>
            <div className="cs-set-desc">
              {text(
                '配置系统 HTTP / SOCKS 代理与绕过列表',
                'Configure the HTTP / SOCKS system proxy and bypass list',
              )}
            </div>
          </div>
          <SwitchButton
            checked={systemProxyEnabled}
            label={text('系统代理', 'System proxy')}
            onChange={onToggleSystemProxy}
          />
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('TUN 虚拟网卡模式', 'TUN virtual interface')}
            </div>
            <div className="cs-set-desc">
              {isTunModeAvailable
                ? text(
                    '接管终端、非代理感知应用与 UDP 流量',
                    'Capture terminal, non-proxy-aware apps and UDP traffic',
                  )
                : text(
                    '当前运行模式不支持 TUN，请先启用系统服务模式',
                    'TUN needs service mode or admin rights on this system',
                  )}
            </div>
          </div>
          <SwitchButton
            checked={tunEnabled}
            label={text('TUN 模式', 'TUN mode')}
            onChange={onToggleTun}
          />
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('系统服务模式（Service）', 'System service mode')}
            </div>
            <div className="cs-set-desc">
              {text(
                '免密配置系统代理并运行 TUN 网卡',
                'Configure the system proxy and TUN without repeated prompts',
              )}
            </div>
          </div>
          <span
            className={`cs-status-badge ${isServiceMode ? 'cs-good' : 'cs-neutral'}`}
          >
            {isServiceMode
              ? text('服务模式正常', 'Service active')
              : runningMode === 'Sidecar'
                ? text('Sidecar 模式', 'Sidecar mode')
                : text('未启用', 'Inactive')}
          </span>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('开机自动启动', 'Launch at login')}
            </div>
            <div className="cs-set-desc">
              {text(
                '登录后自动在后台启动',
                'Start in the background after login',
              )}
            </div>
          </div>
          <SwitchButton
            checked={verge?.enable_auto_launch ?? false}
            label={text('开机自启', 'Launch at login')}
            onChange={(checked) => {
              void patchVerge({ enable_auto_launch: checked }).catch(onError)
            }}
          />
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('静默启动', 'Silent start')}
            </div>
            <div className="cs-set-desc">
              {text(
                '启动时不弹出主窗口，仅驻留状态栏',
                'Start without showing the main window',
              )}
            </div>
          </div>
          <SwitchButton
            checked={verge?.enable_silent_start ?? false}
            label={text('静默启动', 'Silent start')}
            onChange={(checked) => {
              void patchVerge({ enable_silent_start: checked }).catch(onError)
            }}
          />
        </div>
      </div>
      <ExpandButton
        open={expanded}
        onToggle={() => setExpanded((value) => !value)}
      />
      {expanded ? (
        <div className="cs-embedded-settings">
          <SettingSystem onError={onError} />
        </div>
      ) : null}
    </section>
  )
}

const ClashSettingsCard = () => {
  const text = useSurgeText()
  const [expanded, setExpanded] = useState(false)
  const { clash, patchClash, version: coreVersion } = useClash()
  const [, setClashLog] = useClashLog()
  const mixedPort = useDisplayedMixedPort()

  const logLevel = clash?.['log-level'] ?? 'info'
  const externalController = clash?.['external-controller'] ?? ''

  const copy = (value: string) => {
    void navigator.clipboard
      .writeText(value)
      .then(() => showNotice.success(text('已复制', 'Copied'), 1500))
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
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {text('Mihomo 内核设置', 'Mihomo core')}
        </span>
        <span className="cs-panel-meta cs-mono">{coreVersion}</span>
      </div>
      <div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('混合代理端口（Mixed Port）', 'Mixed port')}
            </div>
            <div className="cs-set-desc">
              {text(
                '同时支持 HTTP 与 SOCKS5 入站',
                'HTTP and SOCKS5 inbound in one port',
              )}
            </div>
          </div>
          <button
            type="button"
            className="cs-set-val-btn"
            onClick={() => copy(String(mixedPort))}
          >
            {mixedPort}
          </button>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('允许局域网连接（Allow LAN）', 'Allow LAN')}
            </div>
            <div className="cs-set-desc">
              {text(
                '允许同一网络下的设备共享代理',
                'Let other devices on the same network use the proxy',
              )}
            </div>
          </div>
          <SwitchButton
            checked={clash?.['allow-lan'] ?? false}
            label={text('允许局域网', 'Allow LAN')}
            onChange={(checked) => {
              void patchClash({ 'allow-lan': checked }).catch(onError)
            }}
          />
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('IPv6 支持', 'IPv6 support')}
            </div>
            <div className="cs-set-desc">
              {text(
                '启用 IPv6 路由与 AAAA 记录解析',
                'Enable IPv6 routing and AAAA lookups',
              )}
            </div>
          </div>
          <SwitchButton
            checked={clash?.ipv6 ?? false}
            label={text('IPv6', 'IPv6')}
            onChange={(checked) => {
              void patchClash({ ipv6: checked }).catch(onError)
            }}
          />
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('外部控制器（External Controller）', 'External controller')}
            </div>
            <div className="cs-set-desc">
              {text(
                '本地 RESTful API 监听地址',
                'Local RESTful API listen address',
              )}
            </div>
          </div>
          <button
            type="button"
            className="cs-set-val-btn"
            onClick={() => copy(externalController || '--')}
          >
            {externalController || '--'}
          </button>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('内核日志级别', 'Core log level')}
            </div>
            <div className="cs-set-desc">
              {text(
                '控制内核输出的日志详细程度',
                'Control how verbose core logs are',
              )}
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
                {level}
              </option>
            ))}
          </select>
        </div>
      </div>
      <ExpandButton
        open={expanded}
        onToggle={() => setExpanded((value) => !value)}
      />
      {expanded ? (
        <div className="cs-embedded-settings">
          <SettingClash onError={onError} />
        </div>
      ) : null}
    </section>
  )
}

const AppearanceCard = () => {
  const text = useSurgeText()
  const [expanded, setExpanded] = useState(false)
  const skinRef = useRef<DialogRef>(null)
  const { verge, patchVerge } = useVerge()
  const themeMode = verge?.theme_mode ?? 'system'
  const language = verge?.language ?? 'en'

  return (
    <section className="cs-panel">
      <SkinCenterDialog ref={skinRef} />
      <div className="cs-panel-header cs-bordered">
        <span className="cs-panel-title">
          {text('外观与皮肤', 'Appearance & skins')}
        </span>
        <span className="cs-panel-meta">{verge?.active_skin ?? 'classic'}</span>
      </div>
      <div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('皮肤中心（Skin Center）', 'Skin center')}
            </div>
            <div className="cs-set-desc">
              {text(
                '切换内置皮肤、自定义配色、圆角与侧边栏宽度',
                'Switch built-in skins and tune accent, radius and sidebar width',
              )}
            </div>
          </div>
          <button
            type="button"
            className="cs-primary-btn"
            onClick={() => skinRef.current?.open()}
          >
            {text('打开皮肤中心', 'Open skin center')}
          </button>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">{text('界面外观', 'Appearance')}</div>
            <div className="cs-set-desc">
              {text(
                '自动适配浅色与深色模式',
                'Follow light, dark or system mode',
              )}
            </div>
          </div>
          <div className="cs-segmented">
            {(
              [
                { key: 'light', zh: '浅色', en: 'Light' },
                { key: 'dark', zh: '深色', en: 'Dark' },
                { key: 'system', zh: '系统', en: 'System' },
              ] as const
            ).map((option) => (
              <button
                key={option.key}
                type="button"
                className={`cs-seg-btn${themeMode === option.key ? ' cs-active' : ''}`}
                onClick={() => {
                  void patchVerge({ theme_mode: option.key }).catch(onError)
                }}
              >
                {text(option.zh, option.en)}
              </button>
            ))}
          </div>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">{text('界面语言', 'Language')}</div>
            <div className="cs-set-desc">
              {text('切换应用显示语言', 'Change the display language')}
            </div>
          </div>
          <select
            className="cs-set-select"
            value={language}
            onChange={(event) => {
              void patchVerge({ language: event.target.value }).catch(onError)
            }}
          >
            {supportedLanguages.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('自动进入轻量模式', 'Auto lightweight mode')}
            </div>
            <div className="cs-set-desc">
              {text(
                '关闭窗口后释放 WebView 内存占用',
                'Release WebView memory after closing the window',
              )}
            </div>
          </div>
          <SwitchButton
            checked={verge?.enable_auto_light_weight_mode ?? false}
            label={text('轻量模式', 'Lightweight mode')}
            onChange={(checked) => {
              void patchVerge({
                enable_auto_light_weight_mode: checked,
              }).catch(onError)
            }}
          />
        </div>
      </div>
      <ExpandButton
        open={expanded}
        onToggle={() => setExpanded((value) => !value)}
      />
      {expanded ? (
        <div className="cs-embedded-settings">
          <SettingVergeBasic onError={onError} />
        </div>
      ) : null}
    </section>
  )
}

const AdvancedSettingsCard = () => {
  const text = useSurgeText()
  const [expanded, setExpanded] = useState(false)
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
          {text('备份、数据与更新', 'Data & maintenance')}
        </span>
        <span className="cs-panel-meta cs-mono">v{version}</span>
      </div>
      <div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('配置与日志目录', 'Config & log directories')}
            </div>
            <div className="cs-set-desc">
              {text(
                '在文件管理器中打开本地配置和内核日志目录',
                'Open the local config and core log folders',
              )}
            </div>
          </div>
          <div className="cs-toolbar-group">
            <button
              type="button"
              className="cs-ghost-btn"
              onClick={() => {
                void runAction(openAppDir)
              }}
            >
              {text('配置目录', 'Config dir')}
            </button>
            <button
              type="button"
              className="cs-ghost-btn"
              onClick={() => {
                void runAction(openLogsDir)
              }}
            >
              {text('日志目录', 'Log dir')}
            </button>
          </div>
        </div>
        <div className="cs-inset-row">
          <div>
            <div className="cs-set-label">
              {text('重启 Mihomo 内核', 'Restart Mihomo core')}
            </div>
            <div className="cs-set-desc">
              {text(
                '重载所有配置并重置活跃连接',
                'Reload all config and reset active connections',
              )}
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
              ? text('重启中...', 'Restarting...')
              : text('重启内核', 'Restart core')}
          </button>
        </div>
      </div>
      <ExpandButton
        open={expanded}
        onToggle={() => setExpanded((value) => !value)}
      />
      {expanded ? (
        <div className="cs-embedded-settings">
          <SettingVergeAdvanced onError={onError} />
        </div>
      ) : null}
    </section>
  )
}

export const Settings = () => {
  const text = useSurgeText()

  return (
    <SettingsSearch>
      {(searchHeader, results, hidden) => (
        <div className="cs-page-fill">
          <SurgeTopbar
            title={text('偏好设置', 'Settings')}
            meta={`v${version}`}
            monospace
          >
            {searchHeader}
            <button
              type="button"
              className="cs-ghost-btn"
              onClick={() => {
                void openExternalUrl(
                  'https://clash-verge-rev.github.io/index.html',
                ).catch(onError)
              }}
            >
              <CsIcon name="file" size={13} />
              {text('使用手册', 'Manual')}
            </button>
            <button
              type="button"
              className="cs-ghost-btn"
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
            {results}
            <div
              className="cs-settings-grid"
              style={{ display: hidden ? 'none' : undefined }}
            >
              <div className="cs-settings-col">
                <SystemSettingsCard />
                <ClashSettingsCard />
              </div>
              <div className="cs-settings-col">
                <AppearanceCard />
                <AdvancedSettingsCard />
              </div>
            </div>
          </div>
        </div>
      )}
    </SettingsSearch>
  )
}
