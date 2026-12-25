import {
  createElement,
  lazy,
  Suspense,
  type ComponentType,
  type LazyExoticComponent,
} from 'react'

import type { SkinUiPreset } from '@/services/skin'

import type { SkinBundle, SkinPageKey, SkinShellProps } from './shared/types'

export type SkinPresetKey = Exclude<SkinUiPreset, 'classic'>

const loadedBundles = new Map<SkinPresetKey, SkinBundle>()
const inflightBundles = new Map<SkinPresetKey, Promise<SkinBundle>>()

const loadBundle = (preset: SkinPresetKey): Promise<SkinBundle> => {
  const cached = loadedBundles.get(preset)
  if (cached) return Promise.resolve(cached)

  const existing = inflightBundles.get(preset)
  if (existing) return existing

  const promise = (
    preset === 'warm-paper' ? import('./warm-paper') : import('./cool-slate')
  ).then((module) => {
    const bundle: SkinBundle = {
      Shell: module.Shell,
      pages: {
        home: module.Home,
        proxies: module.Proxies,
        profiles: module.Profiles,
        connections: module.Connections,
        rules: module.Rules,
        logs: module.Logs,
        unlock: module.Unlock,
        settings: module.Settings,
      },
    }
    loadedBundles.set(preset, bundle)
    inflightBundles.delete(preset)
    return bundle
  })

  inflightBundles.set(preset, promise)
  return promise
}

export const preloadSkinBundle = (preset: SkinPresetKey): Promise<void> =>
  loadBundle(preset).then(() => undefined)

export const getLoadedSkinShell = (
  preset: SkinPresetKey,
): ComponentType<SkinShellProps> | undefined => loadedBundles.get(preset)?.Shell

const lazyShell = (preset: SkinPresetKey) =>
  lazy(async () => ({ default: (await loadBundle(preset)).Shell }))

const lazyPage = (preset: SkinPresetKey, page: SkinPageKey) =>
  lazy(async () => ({ default: (await loadBundle(preset)).pages[page] }))

export const skinShells: Record<
  SkinPresetKey,
  LazyExoticComponent<ComponentType<SkinShellProps>>
> = {
  'warm-paper': lazyShell('warm-paper'),
  'cool-slate': lazyShell('cool-slate'),
}

const skinPages: Record<
  SkinPresetKey,
  Record<SkinPageKey, LazyExoticComponent<ComponentType>>
> = {
  'warm-paper': {
    home: lazyPage('warm-paper', 'home'),
    proxies: lazyPage('warm-paper', 'proxies'),
    profiles: lazyPage('warm-paper', 'profiles'),
    connections: lazyPage('warm-paper', 'connections'),
    rules: lazyPage('warm-paper', 'rules'),
    logs: lazyPage('warm-paper', 'logs'),
    unlock: lazyPage('warm-paper', 'unlock'),
    settings: lazyPage('warm-paper', 'settings'),
  },
  'cool-slate': {
    home: lazyPage('cool-slate', 'home'),
    proxies: lazyPage('cool-slate', 'proxies'),
    profiles: lazyPage('cool-slate', 'profiles'),
    connections: lazyPage('cool-slate', 'connections'),
    rules: lazyPage('cool-slate', 'rules'),
    logs: lazyPage('cool-slate', 'logs'),
    unlock: lazyPage('cool-slate', 'unlock'),
    settings: lazyPage('cool-slate', 'settings'),
  },
}

export const SkinPage = ({
  page,
  preset,
}: {
  page: SkinPageKey
  preset: SkinPresetKey
}) => {
  const loaded = loadedBundles.get(preset)
  if (loaded) {
    return createElement(loaded.pages[page])
  }
  return createElement(
    Suspense,
    { fallback: null },
    createElement(skinPages[preset][page]),
  )
}
