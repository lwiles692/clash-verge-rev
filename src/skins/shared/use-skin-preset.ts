import { resolveSkinUiPreset } from '@/features/skin/theme-resolver'
import { useSkins } from '@/hooks/use-skins'
import type { SkinUiPreset } from '@/services/skin'

export const useActiveSkinPreset = (): SkinUiPreset => {
  const { activeSkin } = useSkins()
  return resolveSkinUiPreset(activeSkin)
}
