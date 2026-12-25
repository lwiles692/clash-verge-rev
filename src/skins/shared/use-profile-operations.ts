import {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react'

import { enhanceProfiles, updateProfile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { getProfileSwitch, subscribeProfileSwitch } from '@/services/profiles'
import { revalidateQuery } from '@/services/query-client'

import { importProfileWithRetry } from './import-profile'

export type ProfileAction =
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
  }
}
