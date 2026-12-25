import { useCallback } from 'react'

import { useVerge } from '@/hooks/use-verge'
import type { TranslationKey } from '@/types/generated/i18n-keys'

export interface HomeCardsSettings {
  profile: boolean
  proxy: boolean
  network: boolean
  mode: boolean
  traffic: boolean
  info: boolean
  clashinfo: boolean
  systeminfo: boolean
  test: boolean
  ip: boolean
  [key: string]: boolean
}

export const DEFAULT_HOME_CARDS: HomeCardsSettings = {
  info: false,
  profile: true,
  proxy: true,
  network: true,
  mode: true,
  traffic: true,
  clashinfo: true,
  systeminfo: true,
  test: true,
  ip: true,
}

export interface HomeCardItem {
  key: string
  labelKey: TranslationKey
}

export const HOME_CARD_ITEMS: readonly HomeCardItem[] = [
  { key: 'profile', labelKey: 'home.page.settings.cards.profile' },
  { key: 'proxy', labelKey: 'home.page.settings.cards.currentProxy' },
  { key: 'network', labelKey: 'home.page.settings.cards.network' },
  { key: 'mode', labelKey: 'home.page.settings.cards.proxyMode' },
  { key: 'traffic', labelKey: 'home.page.settings.cards.traffic' },
  { key: 'test', labelKey: 'home.page.settings.cards.tests' },
  { key: 'ip', labelKey: 'home.page.settings.cards.ip' },
  { key: 'clashinfo', labelKey: 'home.page.settings.cards.clashInfo' },
  { key: 'systeminfo', labelKey: 'home.page.settings.cards.systemInfo' },
]

export function useHomeCards() {
  const { verge, patchVerge } = useVerge()
  const homeCards =
    (verge?.home_cards as HomeCardsSettings | undefined) ?? DEFAULT_HOME_CARDS

  const saveHomeCards = useCallback(
    async (next: HomeCardsSettings) => {
      await patchVerge({ home_cards: next })
    },
    [patchVerge],
  )

  return { homeCards, saveHomeCards }
}
