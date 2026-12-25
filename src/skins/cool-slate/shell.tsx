import {
  memo,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { useLocation, useNavigate } from 'react-router'

import { useClash } from '@/hooks/use-clash'
import { useConnectionSummaryData } from '@/hooks/use-connection-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { useVisibility } from '@/hooks/use-visibility'
import { navigationItems } from '@/pages/_navigation-meta'
import { useProxiesData, useRulesData } from '@/providers/app-data-context'
import { entry_lightweight_mode } from '@/services/cmds'
import {
  getProfileSwitch,
  selectProfile,
  subscribeProfileSwitch,
} from '@/services/profiles'
import { formatBytes, formatSpeed } from '@/skins/shared/format'
import { skinNodes } from '@/skins/shared/proxy-groups'
import { SkinMenu } from '@/skins/shared/skin-menu'
import type { SkinShellProps } from '@/skins/shared/types'

import { CsIcon, type IconName } from './icons'
import {
  formatCompactCount,
  formatRelativeSeconds,
  profileQuota,
  useSurgeChinese,
  useSurgeText,
} from './text'

type BadgeKind = 'connections' | 'proxies' | 'rules'

interface NavItem {
  key: string
  path: string
  icon: IconName
  zh: string
  en: string
  badge?: BadgeKind
}

const NAV_SECTIONS: ReadonlyArray<{
  zh: string
  en: string
  items: ReadonlyArray<NavItem>
}> = [
  {
    zh: '监控',
    en: 'Monitor',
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
        badge: 'connections',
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
    zh: '策略与配置',
    en: 'Policies & Profiles',
    items: [
      {
        key: 'proxies',
        path: navigationItems.proxies.path,
        icon: 'proxies',
        zh: '代理策略',
        en: 'Proxies',
        badge: 'proxies',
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
        badge: 'rules',
      },
    ],
  },
  {
    zh: '工具',
    en: 'Tools',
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

const ConnectionsBadge = () => {
  const pageVisible = useVisibility()
  const { response } = useConnectionSummaryData({ enabled: pageVisible })
  const count = response.data.activeConnectionCount
  return count > 0 ? <span className="cs-nav-badge">{count}</span> : null
}

const ProxiesBadge = () => {
  const { proxyView } = useProxiesData(false)
  const nodeCount = useMemo(() => skinNodes(proxyView).length, [proxyView])
  return nodeCount > 0 ? (
    <span className="cs-nav-badge">{nodeCount}</span>
  ) : null
}

const RulesBadge = () => {
  const { rules } = useRulesData()
  return rules.length > 0 ? (
    <span className="cs-nav-badge">{formatCompactCount(rules.length)}</span>
  ) : null
}

const NavBadge = ({ kind }: { kind?: BadgeKind }) => {
  if (kind === 'connections') return <ConnectionsBadge />
  if (kind === 'proxies') return <ProxiesBadge />
  if (kind === 'rules') return <RulesBadge />
  return null
}

const ShellNavItem = memo(
  ({
    item,
    active,
    zh,
    onNavigate,
  }: {
    item: NavItem
    active: boolean
    zh: boolean
    onNavigate: (path: string) => void
  }) => (
    <button
      type="button"
      className={`cs-nav-item${active ? ' cs-active' : ''}`}
      onClick={() => onNavigate(item.path)}
    >
      <CsIcon name={item.icon} />
      {zh ? item.zh : item.en}
      <NavBadge kind={item.badge} />
    </button>
  ),
)

const ProfileSwitcher = () => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const navigate = useNavigate()
  const { current: activeProfile, profiles } = useProfiles()
  const profileSwitch = useSyncExternalStore(
    subscribeProfileSwitch,
    getProfileSwitch,
  )
  const [position, setPosition] = useState<{
    x: number
    y: number
    anchor: HTMLButtonElement
  } | null>(null)
  const closeMenu = useCallback(() => setPosition(null), [])
  const pending =
    profileSwitch &&
    profiles?.items?.find((item) => item.uid === profileSwitch.profile)

  const quota = profileQuota(activeProfile)
  const profileSub = quota
    ? `${text('剩余', 'Left')} ${formatBytes(quota.total - quota.used)}${quota.expireDays !== null ? ` · ${quota.expireDays}${text(' 天', 'd')}` : ''}`
    : activeProfile
      ? formatRelativeSeconds(activeProfile.updated, zh)
      : text('未选择配置', 'No profile')

  return (
    <>
      <button
        type="button"
        className="cs-profile-pill"
        aria-haspopup="menu"
        aria-expanded={!!position}
        onClick={(event) => {
          if (position) {
            closeMenu()
            return
          }
          const anchor = event.currentTarget
          const rect = anchor.getBoundingClientRect()
          setPosition({ x: rect.left, y: rect.bottom + 4, anchor })
        }}
        title={text('点击切换订阅配置', 'Switch profile')}
      >
        <span className="cs-profile-meta">
          <span className="cs-profile-name">
            {pending?.name ??
              activeProfile?.name ??
              text('未选择配置', 'No profile')}
          </span>
          <span className="cs-profile-sub">
            {profileSwitch ? text('切换中…', 'Switching…') : profileSub}
          </span>
        </span>
        <CsIcon name="chevronVertical" size={14} />
      </button>

      {position && (
        <SkinMenu position={position} below close={closeMenu}>
          {profiles?.items?.map((item) => {
            const uid = item.uid
            if (!uid || (item.type !== 'local' && item.type !== 'remote'))
              return null
            const active = uid === profiles.current
            const switching = uid === profileSwitch?.profile
            return (
              <button
                type="button"
                key={uid}
                role="menuitemradio"
                aria-checked={active}
                aria-busy={switching}
                onClick={() => {
                  closeMenu()
                  if (!active && !switching)
                    selectProfile(uid, false, profiles.current)
                }}
              >
                <span className="cs-profile-meta">
                  <span className="cs-profile-name">{item.name || uid}</span>
                  <span className="cs-profile-sub">
                    {item.type === 'local'
                      ? text('本地文件', 'Local file')
                      : text('远程订阅', 'Remote')}
                  </span>
                </span>
                {switching ? (
                  <span>{text('切换中…', 'Switching…')}</span>
                ) : active ? (
                  <span>{text('已激活', 'Active')}</span>
                ) : null}
              </button>
            )
          })}
          <hr />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu()
              void navigate(navigationItems.profiles.path)
            }}
          >
            {text('管理订阅配置', 'Manage profiles')}
          </button>
        </SkinMenu>
      )}
    </>
  )
}

const LiveSpeedRow = () => {
  const text = useSurgeText()
  const pageVisible = useVisibility()
  const { response } = useTrafficData({ enabled: pageVisible })
  const traffic = pageVisible ? response.data : { up: 0, down: 0 }

  return (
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
          {formatSpeed(traffic?.down ?? 0)}
        </span>
      </div>
      <div className="cs-speed-mini">
        <span className="cs-speed-mini-label">
          <span className="cs-dir-dot" style={{ background: 'var(--green)' }} />
          {text('上传', 'Up')}
        </span>
        <span className="cs-speed-mini-val">
          {formatSpeed(traffic?.up ?? 0)}
        </span>
      </div>
    </div>
  )
}

const CoreVersionChip = () => {
  const { version } = useClash()
  return <span className="cs-core-chip">{version}</span>
}

export const Shell = ({ isDark, customTitlebar, children }: SkinShellProps) => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const handleNavigate = useCallback(
    (path: string) => {
      void navigate(path)
    },
    [navigate],
  )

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

          <ProfileSwitcher />

          <nav className="cs-nav-scroll">
            {NAV_SECTIONS.map((section) => (
              <div key={section.en}>
                <div className="cs-nav-section-label">
                  {zh ? section.zh : section.en}
                </div>
                <div className="cs-nav-list">
                  {section.items.map((item) => (
                    <ShellNavItem
                      key={item.key}
                      item={item}
                      active={pathname === item.path}
                      zh={zh}
                      onNavigate={handleNavigate}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>

          <div className="cs-sidebar-footer">
            <LiveSpeedRow />
            <div className="cs-core-strip">
              <CoreVersionChip />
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
