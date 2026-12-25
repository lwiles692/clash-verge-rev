import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'

import { useConnectionSummaryData } from '@/hooks/use-connection-data'
import { useSystemState } from '@/hooks/use-system-state'
import { useVerge } from '@/hooks/use-verge'
import { useVisibility } from '@/hooks/use-visibility'
import { navigationItems } from '@/pages/_navigation-meta'
import { showNotice } from '@/services/notice-service'
import type { SkinShellProps } from '@/skins/shared/types'

import { useWpText } from './i18n'
import { Icon, type WpIconName } from './primitives'

const NARROW_QUERY = '(max-width: 980px)'

const useNarrowWindow = () => {
  const [narrow, setNarrow] = useState(
    () => window.matchMedia(NARROW_QUERY).matches,
  )

  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY)
    const onChange = () => setNarrow(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  return narrow
}

interface NavEntry {
  path: string
  icon: WpIconName
  label: string
  hasConnectionBadge?: boolean
}

const SHORTCUT_PATHS = [
  navigationItems.home.path,
  navigationItems.proxies.path,
  navigationItems.profiles.path,
  navigationItems.connections.path,
  navigationItems.rules.path,
  navigationItems.logs.path,
  navigationItems.unlock.path,
]

const ConnectionNavBadge = () => {
  const pageVisible = useVisibility()
  const {
    response: { data: connectionSummary },
  } = useConnectionSummaryData({ enabled: pageVisible })
  const activeCount = connectionSummary.activeConnectionCount
  return activeCount > 0 ? (
    <span className="nav-badge">{activeCount}</span>
  ) : null
}

const CoreStatusPill = () => {
  const text = useWpText()
  const { runningMode } = useSystemState()
  const coreRunning = runningMode !== 'NotRunning'
  const coreLabel = coreRunning ? text.coreRunning : text.coreStopped
  return (
    <NavLink
      className="core-pill"
      to={navigationItems.home.path}
      aria-label={coreLabel}
    >
      <span
        className={`dot ${coreRunning ? 'dot-green' : 'dot-gray'}`}
        aria-hidden="true"
      />
      <span className="core-pill-text">{coreLabel}</span>
      <span className="core-pill-sub">Mihomo</span>
    </NavLink>
  )
}

export const Shell = ({
  isDark,
  navCollapsed,
  decorated,
  customTitlebar,
  children,
}: SkinShellProps) => {
  const text = useWpText()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { patchVerge } = useVerge()
  const narrow = useNarrowWindow()
  const mainRef = useRef<HTMLElement>(null)
  const scrollPositionsRef = useRef<Record<string, number>>({})
  const prevPathRef = useRef(pathname)

  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    const prevPath = prevPathRef.current
    if (prevPath !== pathname) {
      scrollPositionsRef.current[prevPath] = main.scrollTop
      prevPathRef.current = pathname
      main.scrollTop = scrollPositionsRef.current[pathname] ?? 0
    }
  }, [pathname])

  const rail = navCollapsed || narrow

  const toggleSidebar = () => {
    patchVerge({ collapse_navbar: !navCollapsed }).catch((error: unknown) => {
      showNotice.error(error)
    })
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return
      if (event.key === ',') {
        event.preventDefault()
        void navigate(navigationItems.settings.path)
        return
      }
      const index = Number.parseInt(event.key, 10)
      if (index >= 1 && index <= SHORTCUT_PATHS.length) {
        event.preventDefault()
        void navigate(SHORTCUT_PATHS[index - 1])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate])

  const groups = useMemo<Array<{ title: string; items: NavEntry[] }>>(
    () => [
      {
        title: text.navGroupStatus,
        items: [
          {
            path: navigationItems.home.path,
            icon: 'grid',
            label: text.navHome,
          },
          {
            path: navigationItems.proxies.path,
            icon: 'route',
            label: text.navProxies,
          },
          {
            path: navigationItems.profiles.path,
            icon: 'layers',
            label: text.navProfiles,
          },
        ],
      },
      {
        title: text.navGroupDiagnostics,
        items: [
          {
            path: navigationItems.connections.path,
            icon: 'activity',
            label: text.navConnections,
            hasConnectionBadge: true,
          },
          {
            path: navigationItems.rules.path,
            icon: 'branch',
            label: text.navRules,
          },
          {
            path: navigationItems.logs.path,
            icon: 'terminal',
            label: text.navLogs,
          },
        ],
      },
      {
        title: text.navGroupTools,
        items: [
          {
            path: navigationItems.unlock.path,
            icon: 'shield',
            label: text.navUnlock,
          },
        ],
      },
    ],
    [text],
  )

  return (
    <div
      className={`wp-root${isDark ? ' wp-dark' : ''}`}
      data-skin-shell="warm-paper"
    >
      <div className="ambient-backdrop" aria-hidden="true" />
      {decorated === false ? customTitlebar : null}
      <div className={`app-window${rail ? ' is-rail' : ''}`}>
        <aside className="sidebar">
          <div className="window-strip" data-tauri-drag-region="true">
            {narrow ? null : (
              <button
                type="button"
                className="icon-btn sidebar-toggle"
                aria-label={rail ? text.expandSidebar : text.collapseSidebar}
                aria-expanded={!rail}
                onClick={toggleSidebar}
              >
                <Icon name="panel-left" />
              </button>
            )}
          </div>
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <title>Clash</title>
                <path d="M5 7h7.5a3 3 0 0 1 0 6H11a3 3 0 0 0 0 6h8" />
                <circle
                  cx="5"
                  cy="7"
                  r="1.6"
                  fill="currentColor"
                  stroke="none"
                />
                <circle
                  cx="19"
                  cy="19"
                  r="1.6"
                  fill="currentColor"
                  stroke="none"
                />
              </svg>
            </div>
            <div className="brand-copy">
              <div className="brand-name">Clash</div>
              <div className="brand-sub">{text.brandSub}</div>
            </div>
          </div>
          <nav className="side-nav" aria-label={text.navGroupStatus}>
            {groups.map((group) => (
              <div className="nav-group" key={group.title}>
                <p className="nav-group-title">{group.title}</p>
                {group.items.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) =>
                      `nav-item${isActive ? ' is-active' : ''}`
                    }
                    aria-label={item.label}
                  >
                    <Icon name={item.icon} />
                    <span className="nav-label">{item.label}</span>
                    {item.hasConnectionBadge ? <ConnectionNavBadge /> : null}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <footer className="sidebar-footer">
            <CoreStatusPill />
            <NavLink
              to={navigationItems.settings.path}
              className={({ isActive }) =>
                `nav-item${isActive ? ' is-active' : ''}`
              }
              aria-label={text.navSettings}
            >
              <Icon name="sliders" />
              <span className="nav-label">{text.navSettings}</span>
              <span className="nav-shortcut">⌘,</span>
            </NavLink>
          </footer>
        </aside>
        <main className="main" ref={mainRef}>
          {children}
        </main>
      </div>
    </div>
  )
}
