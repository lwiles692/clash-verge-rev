import {
  memo,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { useClash } from '@/hooks/use-clash'
import { useConnectionSummaryData } from '@/hooks/use-connection-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { useVerge } from '@/hooks/use-verge'
import { useVisibility } from '@/hooks/use-visibility'
import { navigationItems } from '@/pages/_navigation-meta'
import { useProxiesData, useRulesData } from '@/providers/app-data-context'
import { entry_lightweight_mode } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import {
  getProfileSwitch,
  selectProfile,
  subscribeProfileSwitch,
} from '@/services/profiles'
import { formatBytes, formatSpeed } from '@/skins/shared/format'
import { skinNodes } from '@/skins/shared/proxy-groups'
import { SkinMenu } from '@/skins/shared/skin-menu'
import type { SkinShellProps } from '@/skins/shared/types'
import type { TranslationKey } from '@/types/generated/i18n-keys'

import { CsIcon, type IconName } from './icons'
import {
  formatCompactCount,
  formatRelativeSeconds,
  initialsOf,
  profileQuota,
} from './text'

type BadgeKind = 'connections' | 'proxies' | 'rules'

interface NavItem {
  key: string
  path: string
  icon: IconName
  labelKey: TranslationKey
  badge?: BadgeKind
}

const NAV_SECTIONS: ReadonlyArray<{
  labelKey: TranslationKey
  items: ReadonlyArray<NavItem>
}> = [
  {
    labelKey: 'skin.coolSlate.navSection.monitor',
    items: [
      {
        key: 'home',
        path: navigationItems.home.path,
        icon: 'overview',
        labelKey: 'skin.nav.home',
      },
      {
        key: 'connections',
        path: navigationItems.connections.path,
        icon: 'connections',
        labelKey: 'skin.nav.connections',
        badge: 'connections',
      },
      {
        key: 'logs',
        path: navigationItems.logs.path,
        icon: 'logs',
        labelKey: 'skin.nav.logs',
      },
    ],
  },
  {
    labelKey: 'skin.coolSlate.navSection.policies',
    items: [
      {
        key: 'proxies',
        path: navigationItems.proxies.path,
        icon: 'proxies',
        labelKey: 'skin.nav.proxies',
        badge: 'proxies',
      },
      {
        key: 'profiles',
        path: navigationItems.profiles.path,
        icon: 'profiles',
        labelKey: 'skin.nav.profiles',
      },
      {
        key: 'rules',
        path: navigationItems.rules.path,
        icon: 'rules',
        labelKey: 'skin.nav.rules',
        badge: 'rules',
      },
    ],
  },
  {
    labelKey: 'skin.common.navGroupTools',
    items: [
      {
        key: 'unlock',
        path: navigationItems.unlock.path,
        icon: 'unlock',
        labelKey: 'skin.nav.unlock',
      },
      {
        key: 'settings',
        path: navigationItems.settings.path,
        icon: 'settings',
        labelKey: 'skin.nav.settings',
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
    collapsed,
    onNavigate,
  }: {
    item: NavItem
    active: boolean
    collapsed: boolean
    onNavigate: (path: string) => void
  }) => {
    const { t } = useTranslation()
    const label = t(item.labelKey)
    return (
      <button
        type="button"
        className={`cs-nav-item${active ? ' cs-active' : ''}`}
        aria-current={active ? 'page' : undefined}
        aria-label={label}
        title={collapsed ? label : undefined}
        onClick={() => onNavigate(item.path)}
      >
        <CsIcon name={item.icon} />
        <span className="cs-nav-label">{label}</span>
        <NavBadge kind={item.badge} />
      </button>
    )
  },
)

const ProfileSwitcher = ({ collapsed }: { collapsed: boolean }) => {
  const { t } = useTranslation()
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
  const displayName =
    pending?.name ??
    activeProfile?.name ??
    t('skin.common.profilesSubtitleEmpty')
  const profileTitle = collapsed
    ? displayName
    : t('skin.coolSlate.switchProfile')

  const quota = profileQuota(activeProfile)
  const profileSub = quota
    ? `${t('skin.coolSlate.left')} ${formatBytes(quota.total - quota.used)}${quota.expireDays !== null ? ` · ${t('skin.common.expireDays', { n: quota.expireDays })}` : ''}`
    : activeProfile
      ? formatRelativeSeconds(activeProfile.updated)
      : t('skin.common.profilesSubtitleEmpty')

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
        title={profileTitle}
      >
        <span className="cs-profile-avatar" aria-hidden="true">
          {initialsOf(displayName)}
        </span>
        <span className="cs-profile-meta">
          <span className="cs-profile-name">{displayName}</span>
          <span className="cs-profile-sub">
            {profileSwitch ? t('skin.coolSlate.switching') : profileSub}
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
                      ? t('skin.common.localProfileFile')
                      : t('profiles.modals.profileForm.types.remote')}
                  </span>
                </span>
                {switching ? (
                  <span>{t('skin.coolSlate.switching')}</span>
                ) : active ? (
                  <span>{t('skin.common.active')}</span>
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
            {t('skin.coolSlate.manageProfiles')}
          </button>
        </SkinMenu>
      )}
    </>
  )
}

const LiveSpeedRow = () => {
  const { t } = useTranslation()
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
          {t('skin.common.colDown')}
        </span>
        <span className="cs-speed-mini-val">
          {formatSpeed(traffic?.down ?? 0)}
        </span>
      </div>
      <div className="cs-speed-mini">
        <span className="cs-speed-mini-label">
          <span className="cs-dir-dot" style={{ background: 'var(--green)' }} />
          {t('skin.common.colUp')}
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

export const Shell = ({
  isDark,
  navCollapsed,
  customTitlebar,
  children,
}: SkinShellProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { patchVerge } = useVerge()

  const handleNavigate = useCallback(
    (path: string) => {
      void navigate(path)
    },
    [navigate],
  )

  const toggleNav = useCallback(() => {
    patchVerge({ collapse_navbar: !navCollapsed }).catch((error: unknown) => {
      showNotice.error(error)
    })
  }, [navCollapsed, patchVerge])

  const navToggleLabel = t(
    navCollapsed
      ? 'layout.components.navigation.menu.expandNavBar'
      : 'layout.components.navigation.menu.collapseNavBar',
  )

  return (
    <div
      className={`cs-root${isDark ? ' cs-dark' : ''}`}
      data-skin-shell="cool-slate"
    >
      {customTitlebar}
      <div className={`cs-app-shell${navCollapsed ? ' cs-collapsed' : ''}`}>
        <aside className="cs-sidebar">
          <div className="cs-window-bar" data-tauri-drag-region="true">
            <span className="cs-brand-tag">
              <span className="cs-brand-dot" />
              Clash Verge
            </span>
            <button
              type="button"
              className="cs-nav-toggle"
              data-tauri-drag-region="false"
              aria-label={navToggleLabel}
              aria-expanded={!navCollapsed}
              title={navToggleLabel}
              onClick={toggleNav}
            >
              <CsIcon name="sidebar" />
            </button>
          </div>

          <ProfileSwitcher collapsed={navCollapsed} />

          <nav className="cs-nav-scroll">
            {NAV_SECTIONS.map((section) => (
              <div key={section.labelKey}>
                <div className="cs-nav-section-label">
                  {t(section.labelKey)}
                </div>
                <div className="cs-nav-list">
                  {section.items.map((item) => (
                    <ShellNavItem
                      key={item.key}
                      item={item}
                      active={pathname === item.path}
                      collapsed={navCollapsed}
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
                aria-label={t('skin.coolSlate.lightweight')}
                title={
                  navCollapsed ? t('skin.coolSlate.lightweight') : undefined
                }
                onClick={() => {
                  void entry_lightweight_mode().catch((error: unknown) => {
                    console.error(error)
                  })
                }}
              >
                <CsIcon name="bolt" size={12} strokeWidth={2} />
                <span className="cs-btn-label">
                  {t('skin.coolSlate.lightweight')}
                </span>
              </button>
            </div>
          </div>
        </aside>

        <main className="cs-main-area">{children}</main>
      </div>
    </div>
  )
}
