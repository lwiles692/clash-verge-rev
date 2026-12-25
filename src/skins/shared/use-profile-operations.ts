import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react'

import { useProfiles } from '@/hooks/use-profiles'
import {
  deleteProfile,
  enhanceProfiles,
  reorderProfile,
  updateProfile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { errorDetail, showNotice } from '@/services/notice-service'
import {
  fetchProfilesIntoCache,
  getProfileSwitch,
  subscribeProfileSwitch,
} from '@/services/profiles'
import { revalidateQuery } from '@/services/query-client'

import { importProfileWithRetry } from './import-profile'
import {
  deleteProfilesSequentially,
  isProfileDeleteProtectedError,
} from './profile-batch-delete'

type ProfileAction =
  | {
      kind: 'menu'
      item: IProfileItem
      x: number
      y: number
      anchor?: HTMLElement
    }
  | { kind: 'info'; item?: IProfileItem }
  | {
      kind:
        | 'qr'
        | 'profile'
        | 'merge'
        | 'script'
        | 'rules'
        | 'proxies'
        | 'groups'
      item: IProfileItem
    }
  | { kind: 'global-merge' | 'global-script' | 'runtime' }

export async function importSkinProfile(url: string) {
  const result = await mutate(
    () =>
      importProfileWithRetry(url, () =>
        showNotice.info('profiles.page.feedback.notifications.importRetry'),
      ),
    { id: 'import-profile', errorNotice: false, revalidate: [['getProfiles']] },
  )
  if (!result.ok) {
    showNotice.warning('profiles.page.feedback.errors.importFailed')
    return false
  }
  showNotice.success(
    result.value === 'proxy'
      ? 'shared.feedback.notifications.importWithClashProxy'
      : 'shared.feedback.notifications.importSuccess',
  )
  return true
}

export function useProfileOperations() {
  const { profiles, mutateProfiles } = useProfiles()
  const profilesRef = useRef(profiles)
  profilesRef.current = profiles
  const [action, setAction] = useState<ProfileAction | null>(null)
  const close = useCallback(() => setAction(null), [])
  const menu = (item: IProfileItem, event: MouseEvent<HTMLElement>) => {
    event.preventDefault()
    if (event.type === 'contextmenu') {
      setAction({ kind: 'menu', item, x: event.clientX, y: event.clientY })
    } else {
      const anchor = event.currentTarget
      const rect = anchor.getBoundingClientRect()
      setAction({
        kind: 'menu',
        item,
        x: rect.left,
        y: rect.bottom + 4,
        anchor,
      })
    }
  }
  const profileSwitch = useSyncExternalStore(
    subscribeProfileSwitch,
    getProfileSwitch,
  )
  const [reactivating, setReactivating] = useState(false)
  const [enhanceFailed, setEnhanceFailed] = useState(false)
  const onFileSaved = () => {
    setEnhanceFailed(false)
    void revalidateQuery(['getRuntimeLogs']).catch(() => {})
  }
  const enhance = useCallback(
    async (failure = 'profiles.page.feedback.errors.enhanceFailed') => {
      try {
        const result = await mutate(enhanceProfiles, {
          id: 'enhance-profiles',
          errorNotice: false,
        })
        const activated = result.ok && result.value === true
        setEnhanceFailed(!activated)
        if (!activated) showNotice.warning(failure)
        return activated
      } catch (error) {
        setEnhanceFailed(true)
        showNotice.error(failure, error)
        return false
      } finally {
        void revalidateQuery(['getRuntimeLogs']).catch(() => {})
      }
    },
    [],
  )
  const reactivate = async () => {
    if (reactivating || getProfileSwitch()) {
      showNotice.warning('profiles.page.feedback.notifications.switchBusy')
      return
    }
    setReactivating(true)
    try {
      if (await enhance())
        showNotice.success(
          'profiles.page.feedback.notifications.profileReactivated',
        )
    } finally {
      setReactivating(false)
    }
  }
  const [forceRefreshing, setForceRefreshing] = useState(false)
  const forceRefreshingRef = useRef(false)
  const forceRefresh = useCallback(async () => {
    if (forceRefreshingRef.current) return false
    forceRefreshingRef.current = true
    setForceRefreshing(true)
    try {
      await Promise.all([revalidateQuery(['getRuntimeLogs']), mutateProfiles()])
      await new Promise((resolve) => setTimeout(resolve, 500))
      if (!(await enhance())) return false
      showNotice.success(
        'profiles.page.feedback.notices.forceRefreshCompleted',
        2000,
      )
      return true
    } catch (error) {
      showNotice.error(
        'profiles.page.feedback.notices.emergencyRefreshFailed',
        { message: errorDetail(error) },
        4000,
      )
      return false
    } finally {
      forceRefreshingRef.current = false
      setForceRefreshing(false)
    }
  }, [enhance, mutateProfiles])
  const reorder = useCallback(
    async (activeId: string, overId: string) => {
      if (!activeId || !overId || activeId === overId) return true
      try {
        const result = await mutate(() => reorderProfile(activeId, overId), {
          id: 'reorder-profile',
          errorNotice: false,
        })
        if (!result.ok) {
          showNotice.warning('profiles.page.feedback.notifications.switchBusy')
          return false
        }
        void mutateProfiles().catch(console.error)
        return true
      } catch (error) {
        showNotice.error(error)
        return false
      }
    },
    [mutateProfiles],
  )
  const deleteBatch = useCallback(
    async (uids: readonly string[]) => {
      const { deleted, skipped, failed, error } =
        await deleteProfilesSequentially({
          uids,
          isProtected: async (uid) => {
            if (getProfileSwitch()?.profile === uid) return true
            if (profilesRef.current?.current === uid) return true
            const fresh = await fetchProfilesIntoCache()
            if (getProfileSwitch()?.profile === uid) return true
            return fresh?.current === uid
          },
          deleteOne: async (uid) => {
            try {
              const result = await mutate(() => deleteProfile(uid, true), {
                id: 'delete-profile',
                errorNotice: false,
              })
              return result.ok ? 'deleted' : 'failed'
            } catch (deleteError) {
              if (isProfileDeleteProtectedError(deleteError)) return 'protected'
              throw deleteError
            }
          },
        })
      if (failed) {
        showNotice.error(error ?? 'profiles.page.feedback.errors.deleteFailed')
      }
      if (skipped.length > 0) {
        showNotice.warning('skin.common.deleteProfileActive')
      }
      await mutateProfiles().catch(console.error)
      await revalidateQuery(['getRuntimeLogs']).catch(console.error)
      if (!failed && skipped.length === 0 && deleted.length > 0) {
        showNotice.success('profiles.page.feedback.notifications.batchDeleted')
      }
      return { deleted, failed, skipped }
    },
    [mutateProfiles],
  )
  const [updatingIds, setUpdatingIds] = useState<string[]>([])
  const pendingRef = useRef(new Map<string, Promise<boolean>>())
  const updateOne = useCallback(
    async (uid: string, notify: boolean, option?: IProfileOption) => {
      const existing = pendingRef.current.get(uid)
      if (existing) return existing
      const work = mutate(() => updateProfile(uid, option), {
        id: 'update-profile:' + uid,
        errorNotice: false,
        revalidate: [['getProfiles']],
      })
        .then((result) => result.ok)
        .catch((error) => {
          if (notify) showNotice.error(error)
          return false
        })
      pendingRef.current.set(uid, work)
      setUpdatingIds([...pendingRef.current.keys()])
      try {
        return await work
      } finally {
        pendingRef.current.delete(uid)
        setUpdatingIds([...pendingRef.current.keys()])
      }
    },
    [],
  )
  return {
    action,
    open: setAction,
    close,
    menu,
    profileSwitch,
    reactivate,
    reactivating,
    enhance,
    enhanceFailed,
    onFileSaved,
    updatingIds,
    updateOne,
    forceRefresh,
    forceRefreshing,
    reorder,
    deleteBatch,
  }
}
