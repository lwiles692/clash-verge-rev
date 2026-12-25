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

const loadBundle = async (preset: SkinPresetKey): Promise<SkinBundle> => {
  const module =
    preset === 'warm-paper'
      ? await import('./warm-paper')
      : await import('./cool-slate')
  return {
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
}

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
}) =>
  createElement(
    Suspense,
    { fallback: null },
    createElement(skinPages[preset][page]),
  )
