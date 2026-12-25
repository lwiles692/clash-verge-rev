import { Paper, ThemeProvider } from '@mui/material'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import {
  Activity,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'

import { BaseErrorBoundary } from '@/components/base'
import { LayoutSidebar } from '@/components/layout/layout-sidebar'
import { NoticeManager } from '@/components/layout/notice-manager'
import { ServiceMigrationDialog } from '@/components/layout/service-migration-dialog'
import { SysproxyPrivilegeDialog } from '@/components/layout/sysproxy-privilege-dialog'
import {
  WindowControls,
  WindowResizeHandles,
} from '@/components/layout/window-controller'
import { useI18n } from '@/hooks/use-i18n'
import { useVerge } from '@/hooks/use-verge'
import { useWindowDecorations } from '@/hooks/use-window'
import { useEventBus } from '@/services/bus'
import { handleNoticeMessage } from '@/services/notice-handlers'
import { useThemeMode } from '@/services/states'
import {
  getLoadedSkinShell,
  SkinPage,
  skinShells,
  type SkinPresetKey,
} from '@/skins/registry'
import type { SkinPageKey } from '@/skins/shared/types'
import { SkinPageActiveContext } from '@/skins/shared/use-skin-active'
import getSystem from '@/utils/get-system'

import {
  useCustomTheme,
  useLoadingOverlay,
  usePendingFailures,
} from './_layout/hooks'
import { navigationItems } from './_navigation-meta'

import 'dayjs/locale/ar'
import 'dayjs/locale/de'
import 'dayjs/locale/es'
import 'dayjs/locale/fa'
import 'dayjs/locale/id'
import 'dayjs/locale/ja'
import 'dayjs/locale/ko'
import 'dayjs/locale/pt'
import 'dayjs/locale/ru'
import 'dayjs/locale/tr'
import 'dayjs/locale/vi'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/zh-tw'

dayjs.extend(relativeTime)

const DAYJS_LOCALE_ALIASES: Record<string, string> = {
  jp: 'ja',
  zh: 'zh-cn',
  zhtw: 'zh-tw',
}

const DAYJS_LOCALES = new Set([
  'ar',
  'de',
  'en',
  'es',
  'fa',
  'id',
  'ja',
  'ko',
  'pt',
  'ru',
  'tr',
  'vi',
  'zh-cn',
  'zh-tw',
])

const resolveDayjsLocale = (language: string) => {
  const locale = DAYJS_LOCALE_ALIASES[language] ?? language
  return DAYJS_LOCALES.has(locale) ? locale : 'en'
}

const OS = getSystem()

const SKIN_PATH_TO_PAGE: Record<string, SkinPageKey> = {
  [navigationItems.home.path]: 'home',
  [navigationItems.proxies.path]: 'proxies',
  [navigationItems.profiles.path]: 'profiles',
  [navigationItems.connections.path]: 'connections',
  [navigationItems.rules.path]: 'rules',
  [navigationItems.logs.path]: 'logs',
  [navigationItems.unlock.path]: 'unlock',
  [navigationItems.settings.path]: 'settings',
}

const IDLE_PREWARM_PAGES: readonly SkinPageKey[] = ['proxies', 'rules']

const SkinPageHost = ({ preset }: { preset: SkinPresetKey }) => {
  const { pathname } = useLocation()
  const activePage = SKIN_PATH_TO_PAGE[pathname]
  const [visited, setVisited] = useState<SkinPageKey[]>(() =>
    activePage ? [activePage] : [],
  )

  const mountedPages = useMemo(() => {
    if (!activePage || visited.includes(activePage)) return visited
    return [...visited, activePage]
  }, [activePage, visited])

  useEffect(() => {
    if (!activePage) return
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      setVisited((prev) =>
        prev.includes(activePage) ? prev : [...prev, activePage],
      )
    })
    return () => {
      cancelled = true
    }
  }, [activePage])

  useEffect(() => {
    const prewarm = () => {
      setVisited((prev) => {
        let next = prev
        for (const page of IDLE_PREWARM_PAGES) {
          if (!next.includes(page)) {
            if (next === prev) next = [...prev]
            next.push(page)
          }
        }
        return next
      })
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prewarm, { timeout: 1200 })
      return () => window.cancelIdleCallback(id)
    }
    const timer = window.setTimeout(prewarm, 350)
    return () => window.clearTimeout(timer)
  }, [])

  if (!activePage) {
    return (
      <BaseErrorBoundary>
        <Outlet />
      </BaseErrorBoundary>
    )
  }

  return (
    <>
      {mountedPages.map((page) => {
        const isActive = page === activePage
        return (
          <Activity key={page} mode={isActive ? 'visible' : 'hidden'}>
            <SkinPageActiveContext value={isActive}>
              <BaseErrorBoundary>
                <SkinPage page={page} preset={preset} />
              </BaseErrorBoundary>
            </SkinPageActiveContext>
          </Activity>
        )
      })}
    </>
  )
}

interface SkinRootProps {
  preset: SkinPresetKey
  isDark: boolean
  navCollapsed: boolean
  decorated: boolean | null
  customTitlebar: React.ReactNode
}

const SkinRoot = ({
  preset,
  isDark,
  navCollapsed,
  decorated,
  customTitlebar,
}: SkinRootProps) => {
  const Shell = getLoadedSkinShell(preset) ?? skinShells[preset]
  return (
    <Shell
      isDark={isDark}
      navCollapsed={navCollapsed}
      decorated={decorated}
      customTitlebar={customTitlebar}
    >
      <SkinPageHost key={preset} preset={preset} />
    </Shell>
  )
}

interface ClassicLayoutProps {
  navCollapsed: boolean
  isDark: boolean
  decorated: boolean | null
  customTitlebar: React.ReactNode
}

const ClassicLayout = ({
  navCollapsed,
  isDark,
  decorated,
  customTitlebar,
}: ClassicLayoutProps) => (
  <Paper
    square
    elevation={0}
    className={`${OS} layout${navCollapsed ? ' layout--nav-collapsed' : ''}`}
    style={{
      borderTopLeftRadius: '0px',
      borderTopRightRadius: '0px',
    }}
    onContextMenu={(e) => {
      if (
        OS === 'windows' &&
        !['input', 'textarea'].includes(
          e.currentTarget.tagName.toLowerCase(),
        ) &&
        !e.currentTarget.isContentEditable
      ) {
        e.preventDefault()
      }
    }}
    sx={[
      ({ palette }) => ({ bgcolor: palette.background.paper }),
      OS === 'linux'
        ? {
            borderRadius: '8px',
            width: '100vw',
            height: '100vh',
          }
        : {},
    ]}
  >
    {decorated === false && <WindowResizeHandles />}

    {customTitlebar}

    <div className="layout-content">
      <LayoutSidebar isDark={isDark} isCollapsed={navCollapsed} />

      <div className="layout-content__right">
        <div className="the-bar"></div>
        <div className="the-content">
          <BaseErrorBoundary>
            <Outlet />
          </BaseErrorBoundary>
        </div>
      </div>
    </div>
  </Paper>
)

const Layout = () => {
  const mode = useThemeMode()
  const isDark = mode !== 'light'
  const { theme, themeReady, uiPreset } = useCustomTheme()
  const { verge } = useVerge()
  const { language } = verge ?? {}
  const navCollapsed = verge?.collapse_navbar ?? false
  const { switchLanguage } = useI18n()
  const navigate = useNavigate()
  const { decorated } = useWindowDecorations()

  const customTitlebar = useMemo(
    () =>
      decorated === false ? (
        <div className={`the_titlebar the_titlebar--${OS}`}>
          <div
            className="the_titlebar-drag-region"
            data-tauri-drag-region="true"
          />
          <WindowControls />
        </div>
      ) : null,
    [decorated],
  )

  useLoadingOverlay(themeReady)

  const handleNotice = useCallback(
    (payload: [string, string]) => {
      const [status, msg] = payload
      try {
        handleNoticeMessage(status, msg, (path, options) => {
          Promise.resolve(navigate(path, options)).catch(console.error)
        })
      } catch (error) {
        console.error('[通知处理] 失败:', error)
      }
    },
    [navigate],
  )

  useEventBus(handleNotice)
  usePendingFailures()

  useEffect(() => {
    if (language) {
      dayjs.locale(resolveDayjsLocale(language))
      void switchLanguage(language)
    }
  }, [language, switchLanguage])

  if (!themeReady) {
    return (
      <div
        style={{
          width: '100vw',
          height: '100vh',
          background: mode === 'light' ? '#fff' : '#181a1b',
          transition: 'background 0.2s',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: mode === 'light' ? '#333' : '#fff',
        }}
      ></div>
    )
  }

  return (
    <ThemeProvider theme={theme}>
      <NoticeManager position={verge?.notice_position} />
      <ServiceMigrationDialog />
      <SysproxyPrivilegeDialog />
      {uiPreset === 'classic' ? (
        <ClassicLayout
          navCollapsed={navCollapsed}
          isDark={isDark}
          decorated={decorated}
          customTitlebar={customTitlebar}
        />
      ) : (
        <Suspense fallback={null}>
          {decorated === false && <WindowResizeHandles />}
          <SkinRoot
            preset={uiPreset}
            isDark={isDark}
            navCollapsed={navCollapsed}
            decorated={decorated}
            customTitlebar={customTitlebar}
          />
        </Suspense>
      )}
    </ThemeProvider>
  )
}

export default Layout
