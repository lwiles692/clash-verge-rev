import {
  resolveActiveSkin,
  resolveSkinUiPreset,
} from '@/features/skin/theme-resolver'

import { getVergeConfig } from './cmds'
import {
  getCachedLanguage,
  initializeLanguage,
  resolveLanguage,
  resolveSupportedLanguage,
} from './i18n'
import { type SkinPackage, listSkins } from './skin'

let vergeConfigCache: IVergeConfig | null | undefined
let skinsCache: SkinPackage[] | null | undefined

const detectSystemTheme = (): 'light' | 'dark' => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

const getThemeModeFromWindow = (): IVergeConfig['theme_mode'] | undefined => {
  if (typeof window === 'undefined') return undefined
  const mode = (
    window as typeof window & {
      __VERGE_INITIAL_THEME_MODE?: unknown
    }
  ).__VERGE_INITIAL_THEME_MODE
  if (mode === 'light' || mode === 'dark' || mode === 'system') {
    return mode
  }
  return undefined
}

export const resolveThemeMode = (
  vergeConfig?: IVergeConfig | null,
): 'light' | 'dark' => {
  const initialMode = vergeConfig?.theme_mode ?? getThemeModeFromWindow()
  if (initialMode === 'dark' || initialMode === 'light') {
    return initialMode
  }
  return detectSystemTheme()
}

export const setPreloadConfig = (config: IVergeConfig | null) => {
  vergeConfigCache = config
}

export const getPreloadConfig = () => vergeConfigCache

export const setPreloadSkins = (skins: SkinPackage[] | null) => {
  skinsCache = skins
}

export const getPreloadSkins = () => skinsCache

const preloadConfig = async () => {
  try {
    const config = await getVergeConfig()
    setPreloadConfig(config)
    return config
  } catch (error) {
    console.warn('[preload.ts] Failed to read Verge config:', error)
    setPreloadConfig(null)
    return null
  }
}

const preloadSkins = async () => {
  try {
    const skins = await listSkins()
    setPreloadSkins(skins)
    return skins
  } catch (error) {
    console.warn('[preload.ts] Failed to read skins:', error)
    setPreloadSkins(null)
    return null
  }
}

export const preloadAppData = async () => {
  const [config, skins] = await Promise.all([preloadConfig(), preloadSkins()])
  const activePreset = resolveSkinUiPreset(
    resolveActiveSkin(skins ?? [], config?.active_skin),
  )
  const initialLanguage =
    resolveSupportedLanguage(config?.language ?? undefined) ??
    getCachedLanguage() ??
    resolveLanguage(
      typeof navigator !== 'undefined' ? navigator.language : undefined,
    )
  await initializeLanguage(initialLanguage)
  const initialThemeMode = resolveThemeMode(config)
  return { initialThemeMode, activePreset }
}
