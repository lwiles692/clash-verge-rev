import { useLocation, useNavigate } from 'react-router'

import { useClash } from '@/hooks/use-clash'
import { useConnectionSummaryData } from '@/hooks/use-connection-data'
import { useVisibility } from '@/hooks/use-visibility'
import { navigationItems } from '@/pages/_navigation-meta'
import { useProxiesData, useRulesData } from '@/providers/app-data-context'
import { entry_lightweight_mode } from '@/services/cmds'
import { formatBytes, formatSpeed } from '@/skins/shared/format'
import type { SkinShellProps } from '@/skins/shared/types'
import { useSkinTelemetry } from '@/skins/shared/use-skin-telemetry'

import { CsIcon, type IconName } from './icons'
import {
  formatCompactCount,
  formatRelativeSeconds,
  profileQuota,
  useSurgeChinese,
  useSurgeText,
} from './text'

interface NavItem {
  key: string
  path: string
  icon: IconName
  zh: string
  en: string
  badge?: string
}

const ShellNavItem = ({
  item,
  active,
  onNavigate,
}: {
  item: NavItem
  active: boolean
  onNavigate: (path: string) => void
}) => {
  const text = useSurgeText()
  return (
    <button
      type="button"
      className={`cs-nav-item${active ? ' cs-active' : ''}`}
      onClick={() => onNavigate(item.path)}
    >
      <CsIcon name={item.icon} />
      {text(item.zh, item.en)}
      {item.badge ? <span className="cs-nav-badge">{item.badge}</span> : null}
    </button>
  )
}

export const Shell = ({ isDark, customTitlebar, children }: SkinShellProps) => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pageVisible = useVisibility()
  const { traffic, activeProfile } = useSkinTelemetry()
  const { version } = useClash()
  const { response: connectionSummary } = useConnectionSummaryData({
    enabled: pageVisible,
  })
  const { proxyView } = useProxiesData(false)
  const { rules } = useRulesData()

  const quota = profileQuota(activeProfile)
  const nodeCount = proxyView ? Object.keys(proxyView.records).length : 0
  const activeConnections = connectionSummary.data.activeConnectionCount
  const profileSub = quota
    ? `${text('剩余', 'Left')} ${formatBytes(quota.total - quota.used)}${quota.expireDays !== null ? ` · ${quota.expireDays}${text(' 天', 'd')}` : ''}`
    : activeProfile
      ? formatRelativeSeconds(activeProfile.updated, zh)
      : text('未选择配置', 'No profile')

  const sections: Array<{ label: string; items: NavItem[] }> = [
    {
      label: text('监控', 'Monitor'),
      items: [
        {
          key: 'home',
          path: navigationItems.home.path,
          icon: 'overview',
          zh: '概览',
          en: 'Overview',
        },
        {
          key: 'connections',
          path: navigationItems.connections.path,
          icon: 'connections',
          zh: '活跃连接',
          en: 'Connections',
          badge: activeConnections > 0 ? String(activeConnections) : undefined,
        },
        {
          key: 'logs',
          path: navigationItems.logs.path,
          icon: 'logs',
          zh: '实时日志',
          en: 'Logs',
        },
      ],
    },
    {
      label: text('策略与配置', 'Policies & Profiles'),
      items: [
        {
          key: 'proxies',
          path: navigationItems.proxies.path,
          icon: 'proxies',
          zh: '代理策略',
          en: 'Proxies',
          badge: nodeCount > 0 ? String(nodeCount) : undefined,
        },
        {
          key: 'profiles',
          path: navigationItems.profiles.path,
          icon: 'profiles',
          zh: '订阅配置',
          en: 'Profiles',
        },
        {
          key: 'rules',
          path: navigationItems.rules.path,
          icon: 'rules',
          zh: '分流规则',
          en: 'Rules',
          badge:
            rules.length > 0 ? formatCompactCount(rules.length) : undefined,
        },
      ],
    },
    {
      label: text('工具', 'Tools'),
      items: [
        {
          key: 'unlock',
          path: navigationItems.unlock.path,
          icon: 'unlock',
          zh: '流媒体解锁',
          en: 'Unlock',
        },
        {
          key: 'settings',
          path: navigationItems.settings.path,
          icon: 'settings',
          zh: '偏好设置',
          en: 'Settings',
        },
      ],
    },
  ]

  return (
    <div
      className={`cs-root${isDark ? ' cs-dark' : ''}`}
      data-skin-shell="cool-slate"
    >
      {customTitlebar}
      <div className="cs-app-shell">
        <aside className="cs-sidebar">
          <div className="cs-window-bar" data-tauri-drag-region="true">
            <span className="cs-brand-tag">
              <span className="cs-brand-dot" />
              Clash Verge
            </span>
          </div>

          <button
            type="button"
            className="cs-profile-pill"
            onClick={() => navigate(navigationItems.profiles.path)}
            title={text('点击切换订阅配置', 'Open profiles')}
          >
            <span className="cs-profile-meta">
              <span className="cs-profile-name">
                {activeProfile?.name ?? text('未选择配置', 'No profile')}
              </span>
              <span className="cs-profile-sub">{profileSub}</span>
            </span>
            <CsIcon name="chevronVertical" size={14} />
          </button>

          <nav className="cs-nav-scroll">
            {sections.map((section) => (
              <div key={section.label}>
                <div className="cs-nav-section-label">{section.label}</div>
                <div className="cs-nav-list">
                  {section.items.map((item) => (
                    <ShellNavItem
                      key={item.key}
                      item={item}
                      active={pathname === item.path}
                      onNavigate={(path) => navigate(path)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>

          <div className="cs-sidebar-footer">
            <div className="cs-live-speed-row">
              <div className="cs-speed-mini">
                <span className="cs-speed-mini-label">
                  <span
                    className="cs-dir-dot"
                    style={{ background: 'var(--accent)' }}
                  />
                  {text('下载', 'Down')}
                </span>
                <span className="cs-speed-mini-val">
                  {formatSpeed(traffic.down)}
                </span>
              </div>
              <div className="cs-speed-mini">
                <span className="cs-speed-mini-label">
                  <span
                    className="cs-dir-dot"
                    style={{ background: 'var(--green)' }}
                  />
                  {text('上传', 'Up')}
                </span>
                <span className="cs-speed-mini-val">
                  {formatSpeed(traffic.up)}
                </span>
              </div>
            </div>
            <div className="cs-core-strip">
              <span className="cs-core-chip">{version}</span>
              <button
                type="button"
                className="cs-lightweight-btn"
                onClick={() => {
                  void entry_lightweight_mode().catch((error: unknown) => {
                    console.error(error)
                  })
                }}
              >
                {text('轻量模式', 'Lightweight')}
              </button>
            </div>
          </div>
        </aside>

        <main className="cs-main-area">{children}</main>
      </div>
    </div>
  )
}
