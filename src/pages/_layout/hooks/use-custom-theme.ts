import { alpha, createTheme, Theme as MuiTheme, Shadows } from '@mui/material'
import {
  getCurrentWebviewWindow,
  WebviewWindow,
} from '@tauri-apps/api/webviewWindow'
import { Theme as TauriOsTheme } from '@tauri-apps/api/window'
import { useEffect, useMemo } from 'react'

import { isHexColor, resolveSkinTheme } from '@/features/skin/theme-resolver'
import { useSkins } from '@/hooks/use-skins'
import { useVerge } from '@/hooks/use-verge'
import { defaultDarkTheme, defaultTheme } from '@/pages/_theme'
import { DEFAULT_SKIN_ID } from '@/services/skin'
import { useSetThemeMode, useThemeMode } from '@/services/states'
import getSystem from '@/utils/get-system'

let cssScopeSupport: boolean | null = null

const canUseCssScope = () => {
  if (cssScopeSupport !== null) {
    return cssScopeSupport
  }
  try {
    const testStyle = document.createElement('style')
    testStyle.textContent = '@scope (:root) { }'
    document.head.appendChild(testStyle)
    cssScopeSupport = !!testStyle.sheet?.cssRules?.length
    document.head.removeChild(testStyle)
  } catch {
    cssScopeSupport = false
  }
  return cssScopeSupport
}

export const useCustomTheme = () => {
  const appWindow: WebviewWindow = useMemo(() => getCurrentWebviewWindow(), [])
  const { verge, isVergeLoading } = useVerge()
  const { activeSkin, isLoading: skinsLoading } = useSkins()
  const { theme_mode, theme_setting } = verge ?? {}
  const mode = useThemeMode()
  const setMode = useSetThemeMode()
  const userBackgroundImage = theme_setting?.background_image || ''
  const hasUserBackground = !!userBackgroundImage
  const resolvedSkin = useMemo(
    () => resolveSkinTheme(activeSkin, mode, theme_setting, canUseCssScope()),
    [activeSkin, mode, theme_setting],
  )
  const resolvedBackgroundColor = resolvedSkin.muiBackgroundDefault
  const waitingForConfig = isVergeLoading
  const waitingForSkin = Boolean(
    verge?.active_skin && verge.active_skin !== DEFAULT_SKIN_ID && skinsLoading,
  )

  useEffect(() => {
    if (theme_mode === 'light' || theme_mode === 'dark') {
      setMode(theme_mode)
    }
  }, [theme_mode, setMode])

  useEffect(() => {
    if (theme_mode !== 'system') {
      return
    }

    let isMounted = true

    const timerId = setTimeout(() => {
      if (!isMounted) return
      appWindow
        .theme()
        .then((systemTheme) => {
          if (isMounted && systemTheme) {
            setMode(systemTheme)
          }
        })
        .catch((err) => {
          console.error('Failed to get initial system theme:', err)
        })
    }, 0)

    const unlistenPromise = appWindow.onThemeChanged(({ payload }) => {
      if (isMounted) {
        setMode(payload)
      }
    })

    return () => {
      isMounted = false
      clearTimeout(timerId)
      unlistenPromise
        .then((unlistenFn) => {
          if (typeof unlistenFn === 'function') {
            unlistenFn()
          }
        })
        .catch((err) => {
          console.error('Failed to unlisten from theme changes:', err)
        })
    }
  }, [theme_mode, appWindow, setMode])

  useEffect(() => {
    if (theme_mode === undefined) {
      return
    }

    if (theme_mode === 'system') {
      appWindow.setTheme(null).catch((err) => {
        console.error(
          'Failed to set window theme to follow system (setTheme(null)):',
          err,
        )
      })
    } else if (mode) {
      appWindow.setTheme(mode as TauriOsTheme).catch((err) => {
        console.error(`Failed to set window theme to ${mode}:`, err)
      })
    }
    if (
      getSystem() === 'macos' &&
      mode &&
      !waitingForConfig &&
      !waitingForSkin
    ) {
      const fallbackBackground =
        mode === 'light'
          ? defaultTheme.background_color
          : defaultDarkTheme.background_color
      const backgroundColor = isHexColor(resolvedBackgroundColor)
        ? resolvedBackgroundColor
        : fallbackBackground
      appWindow.setBackgroundColor(backgroundColor).catch((err) => {
        console.error('Failed to set window background:', err)
      })
    }
  }, [
    mode,
    appWindow,
    theme_mode,
    resolvedBackgroundColor,
    waitingForConfig,
    waitingForSkin,
  ])

  const theme = useMemo(() => {
    const setting = theme_setting || {}
    const dt = mode === 'light' ? defaultTheme : defaultDarkTheme
    let muiTheme: MuiTheme

    try {
      muiTheme = createTheme({
        breakpoints: {
          values: { xs: 0, sm: 650, md: 900, lg: 1200, xl: 1536 },
        },
        palette: {
          mode,
          primary: { main: resolvedSkin.palette.primary_color },
          secondary: { main: resolvedSkin.palette.secondary_color },
          info: { main: resolvedSkin.palette.info_color },
          error: { main: resolvedSkin.palette.error_color },
          warning: { main: resolvedSkin.palette.warning_color },
          success: { main: resolvedSkin.palette.success_color },
          text: {
            primary: resolvedSkin.palette.primary_text,
            secondary: resolvedSkin.palette.secondary_text,
          },
          background: {
            paper: resolvedSkin.muiBackgroundPaper,
            default: resolvedSkin.muiBackgroundDefault,
          },
        },
        shadows: Array(25).fill('none') as Shadows,
        typography: {
          fontFamily: resolvedSkin.fontFamily,
        },
      })
    } catch (e) {
      console.error('Error creating MUI theme, falling back to defaults:', e)
      muiTheme = createTheme({
        breakpoints: {
          values: { xs: 0, sm: 650, md: 900, lg: 1200, xl: 1536 },
        },
        palette: {
          mode,
          primary: { main: dt.primary_color },
          secondary: { main: dt.secondary_color },
          info: { main: dt.info_color },
          error: { main: dt.error_color },
          warning: { main: dt.warning_color },
          success: { main: dt.success_color },
          text: { primary: dt.primary_text, secondary: dt.secondary_text },
          background: {
            paper: dt.background_color,
            default: dt.background_color,
          },
        },
        typography: { fontFamily: dt.font_family },
      })
    }

    const rootEle = document.documentElement
    if (rootEle) {
      const setAttr = (name: string, value: string) => {
        if (rootEle.getAttribute(name) !== value) {
          rootEle.setAttribute(name, value)
        }
      }
      const setVar = (name: string, value: string) => {
        if (rootEle.style.getPropertyValue(name) !== value) {
          rootEle.style.setProperty(name, value)
        }
      }
      setAttr('data-skin', resolvedSkin.skinId)
      setAttr('data-skin-preset', resolvedSkin.uiPreset)
      setAttr('data-theme-mode', resolvedSkin.mode)
      for (const [name, value] of Object.entries(resolvedSkin.cssVariables)) {
        setVar(name, value)
      }
      setVar('--primary-main', muiTheme.palette.primary.main)
      setVar(
        '--background-color-alpha',
        alpha(muiTheme.palette.primary.main, 0.1),
      )
      setVar(
        '--user-background-image',
        hasUserBackground ? `url('${userBackgroundImage}')` : 'none',
      )
      setVar(
        '--background-blend-mode',
        setting.background_blend_mode || 'normal',
      )
      setVar(
        '--background-opacity',
        setting.background_opacity !== undefined
          ? String(setting.background_opacity)
          : '1',
      )
      setAttr('data-css-injection-root', 'true')
    }

    const classicPaperBorderStyles =
      resolvedSkin.uiPreset === 'classic'
        ? `
        /* 修复可能的白色边框 */
        .MuiPaper-root {
          border-color: var(--window-border-color) !important;
        }
      `
        : ''
    const classicResetStyles =
      resolvedSkin.uiPreset === 'classic'
        ? `
        /* 移除可能的白色点或线条 */
        * {
          outline: none !important;
          box-shadow: none !important;
        }
      `
        : ''

    const globalStyles = `
        /* 修复滚动条样式 */
        ::-webkit-scrollbar {
          width: 8px;
          height: 8px;
          background-color: var(--scrollbar-bg);
        }
        ::-webkit-scrollbar-thumb {
          background-color: var(--scrollbar-thumb);
          border-radius: 4px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background-color: ${mode === 'light' ? '#a1a1a1' : '#666666'};
        }

        /* 背景图处理 */
        body {
          font-family: ${resolvedSkin.fontFamily};
          background-color: var(--background-color);
          ${
            hasUserBackground
              ? `
            background-image: var(--user-background-image);
            background-size: cover;
            background-position: center;
            background-attachment: fixed;
            background-blend-mode: var(--background-blend-mode);
            opacity: var(--background-opacity);
          `
              : ''
          }
        }
${classicPaperBorderStyles}
        /* 确保模态框和对话框也使用暗色主题 */
        .MuiDialog-paper {
          background-color: ${resolvedSkin.dialogBackground} !important;
        }
${classicResetStyles}
      `

    const setStyle = (id: string, css: string) => {
      let element = document.querySelector<HTMLStyleElement>(`style#${id}`)
      if (!element) {
        element = document.createElement('style')
        element.id = id
        element.textContent = css
        document.head.appendChild(element)
        return
      }
      if (element.textContent !== css) {
        element.textContent = css
      }
    }
    setStyle('verge-skin-css', resolvedSkin.skinCss)
    setStyle('verge-theme-user-css', resolvedSkin.userCss)
    setStyle('verge-theme', globalStyles)

    return muiTheme
  }, [
    mode,
    resolvedSkin,
    theme_setting,
    userBackgroundImage,
    hasUserBackground,
  ])

  useEffect(() => {
    const id = setTimeout(() => {
      const dom = document.querySelector('#Gradient2')
      if (dom) {
        dom.innerHTML = `
        <stop offset="0%" stop-color="${theme.palette.primary.main}" />
        <stop offset="80%" stop-color="${theme.palette.primary.dark}" />
        <stop offset="100%" stop-color="${theme.palette.primary.dark}" />
        `
      }
    }, 0)
    return () => clearTimeout(id)
  }, [theme.palette.primary.main, theme.palette.primary.dark])

  return {
    theme,
    themeReady: Boolean(theme) && !waitingForConfig && !waitingForSkin,
    uiPreset: resolvedSkin.uiPreset,
  }
}
