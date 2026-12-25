import { useCallback } from 'react'

import {
  CLASSIC_FALLBACK_SKIN,
  resolveActiveSkin,
} from '@/features/skin/theme-resolver'
import { useVerge } from '@/hooks/use-verge'
import { mutate } from '@/services/mutate'
import { getPreloadSkins, setPreloadSkins } from '@/services/preload'
import { revalidateQuery, useQuery } from '@/services/query-client'
import {
  applySkin as applySkinCmd,
  deleteCustomSkin as deleteCustomSkinCmd,
  exportSkinFile as exportSkinFileCmd,
  importSkinFile as importSkinFileCmd,
  listSkins as listSkinsCmd,
  saveCustomSkin as saveCustomSkinCmd,
  type SkinPackage,
} from '@/services/skin'

const FALLBACK_SKINS: SkinPackage[] = [CLASSIC_FALLBACK_SKIN]

export const useSkins = () => {
  const { verge, mutateVerge } = useVerge()
  const initialSkins = getPreloadSkins()
  const { data, error } = useQuery({
    queryKey: ['listSkins'],
    queryFn: async () => {
      const skins = await listSkinsCmd()
      setPreloadSkins(skins)
      return skins
    },
    initialData: initialSkins ?? undefined,
    revalidateOnMount: initialSkins ? false : undefined,
    staleTime: 30000,
  })

  const skins = data && data.length > 0 ? data : FALLBACK_SKINS
  const activeSkin = resolveActiveSkin(skins, verge?.active_skin)
  const activeSkinId = activeSkin.id
  const isLoading = !data && !error

  const applySkin = useCallback(
    async (id: string) => {
      const { value } = await mutate(() => applySkinCmd(id), {
        id: 'skin-mutation',
        errorNotice: false,
        onFulfilled: (applied) => {
          mutateVerge((prev) => ({
            ...(prev ?? {}),
            active_skin: applied.id,
          }))
        },
        revalidate: [['listSkins']],
      })
      return value
    },
    [mutateVerge],
  )

  const saveCustomSkin = useCallback(
    async (skin: SkinPackage, allowOverwrite: boolean) => {
      const { value } = await mutate(
        () => saveCustomSkinCmd(skin, allowOverwrite),
        {
          id: 'skin-mutation',
          errorNotice: false,
          revalidate: [['listSkins']],
        },
      )
      return value
    },
    [],
  )

  const deleteCustomSkin = useCallback(async (id: string) => {
    await mutate(() => deleteCustomSkinCmd(id), {
      id: 'skin-mutation',
      errorNotice: false,
      revalidate: [['listSkins']],
    })
  }, [])

  const importSkinFile = useCallback(async (path: string) => {
    const { value } = await mutate(() => importSkinFileCmd(path), {
      id: 'skin-mutation',
      errorNotice: false,
      revalidate: [['listSkins']],
    })
    return value
  }, [])

  const exportSkinFile = useCallback(async (id: string, path: string) => {
    await mutate(() => exportSkinFileCmd(id, path), {
      id: 'skin-mutation',
      errorNotice: false,
    })
  }, [])

  const refreshSkins = useCallback(() => revalidateQuery(['listSkins']), [])

  return {
    skins,
    activeSkinId,
    activeSkin,
    isLoading,
    error,
    applySkin,
    saveCustomSkin,
    deleteCustomSkin,
    importSkinFile,
    exportSkinFile,
    refreshSkins,
  }
}
