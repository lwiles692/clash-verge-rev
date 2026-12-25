import type { ComponentType, ReactNode } from 'react'

export type SkinPageKey =
  | 'home'
  | 'proxies'
  | 'profiles'
  | 'connections'
  | 'rules'
  | 'logs'
  | 'unlock'
  | 'settings'

export interface SkinShellProps {
  isDark: boolean
  navCollapsed: boolean
  decorated: boolean | null
  customTitlebar: ReactNode
  children: ReactNode
}

export interface SkinBundle {
  Shell: ComponentType<SkinShellProps>
  pages: Record<SkinPageKey, ComponentType>
}
