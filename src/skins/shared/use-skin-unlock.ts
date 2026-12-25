import { Channel } from '@tauri-apps/api/core'
import { useLockFn } from 'ahooks'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  checkMediaUnlock,
  checkMediaUnlockItem,
  getUnlockItems,
  type UnlockItem,
} from '@/services/cmds'
import { showNotice } from '@/services/notice-service'

const UNLOCK_RESULTS_STORAGE_KEY = 'clash_verge_unlock_results'

const normalizeUnlockName = (name: string) => name.trim().toLowerCase()

const getStatusPriority = (status: string) => (status === 'Pending' ? 0 : 1)

const mergeOptionalFields = (preferred: UnlockItem, fallback: UnlockItem) => ({
  ...preferred,
  region: preferred.region ?? fallback.region,
  check_time: preferred.check_time ?? fallback.check_time,
})

const dedupeUnlockItems = (items: UnlockItem[]) => {
  const map = new Map<string, UnlockItem>()

  items.forEach((item) => {
    const key = normalizeUnlockName(item.name)
    const existing = map.get(key)

    if (!existing) {
      map.set(key, item)
      return
    }

    const existingPriority = getStatusPriority(existing.status)
    const itemPriority = getStatusPriority(item.status)

    if (itemPriority > existingPriority) {
      map.set(key, mergeOptionalFields(item, existing))
      return
    }

    if (itemPriority < existingPriority) {
      map.set(key, mergeOptionalFields(existing, item))
      return
    }

    map.set(key, mergeOptionalFields(item, existing))
  })

  return Array.from(map.values())
}

let cachedUnlockItems: UnlockItem[] | null = null

const readStoredUnlockItems = (): UnlockItem[] => {
  if (cachedUnlockItems) return cachedUnlockItems
  try {
    const itemsJson = localStorage.getItem(UNLOCK_RESULTS_STORAGE_KEY)
    if (itemsJson) {
      const parsed = dedupeUnlockItems(JSON.parse(itemsJson) as UnlockItem[])
      cachedUnlockItems = parsed.sort((a, b) => a.name.localeCompare(b.name))
      return cachedUnlockItems
    }
  } catch (err) {
    console.error('Failed to load results from storage:', err)
  }
  return []
}

export const useSkinUnlock = () => {
  const [unlockItems, setUnlockItems] = useState<UnlockItem[]>(
    readStoredUnlockItems,
  )
  const unlockItemsRef = useRef<UnlockItem[]>(unlockItems)
  const [isCheckingAll, setIsCheckingAll] = useState(false)
  const [loadingItems, setLoadingItems] = useState<string[]>([])

  const saveResultsToStorage = (items: UnlockItem[]) => {
    cachedUnlockItems = items
    try {
      localStorage.setItem(UNLOCK_RESULTS_STORAGE_KEY, JSON.stringify(items))
    } catch (err) {
      console.error('Failed to save results to storage:', err)
    }
  }

  const applyItems = useCallback((items: UnlockItem[]) => {
    cachedUnlockItems = items
    unlockItemsRef.current = items
    setUnlockItems(items)
  }, [])

  useEffect(() => {
    const storedItems = readStoredUnlockItems()

    void (async () => {
      try {
        const defaultItems = await getUnlockItems()
        const existingMap = new Map(
          storedItems.map((item) => [normalizeUnlockName(item.name), item]),
        )
        const mergedItems = defaultItems.map((item) => {
          const matchedItem = existingMap.get(normalizeUnlockName(item.name))
          return matchedItem ? { ...matchedItem, name: item.name } : item
        })

        const sortedItems = mergedItems.sort((a, b) =>
          a.name.localeCompare(b.name),
        )
        applyItems(sortedItems)
      } catch (err: any) {
        console.error('Failed to get unlock items:', err)
      }
    })()
  }, [applyItems])

  const checkAllMedia = useLockFn(async () => {
    const onComplete = new Channel<UnlockItem>((result) => {
      const updatedItems = unlockItemsRef.current.map((item) =>
        item.name === result.name ? result : item,
      )
      applyItems(updatedItems)
      setLoadingItems((items) => items.filter((name) => name !== result.name))
    })

    try {
      setIsCheckingAll(true)
      setLoadingItems(unlockItems.map((item) => item.name))
      const result = await checkMediaUnlock(onComplete)
      const sortedItems = result.sort((a, b) => a.name.localeCompare(b.name))

      applyItems(sortedItems)
      saveResultsToStorage(sortedItems)
    } catch (err: any) {
      showNotice.error('tests.unlock.page.messages.detectionTimeout', err)
      console.error('Failed to check media unlock:', err)
    } finally {
      setLoadingItems([])
      setIsCheckingAll(false)
    }
  })

  const checkSingleMedia = useCallback(
    async (name: string) => {
      setLoadingItems((items) => [...items, name])
      try {
        const result = await checkMediaUnlockItem(name)
        const updatedItems = unlockItemsRef.current.map((item) =>
          item.name === name ? result : item,
        )

        applyItems(updatedItems)
        saveResultsToStorage(updatedItems)
      } catch (err: any) {
        showNotice.error(
          'tests.unlock.page.messages.detectionFailedWithName',
          { name },
          err,
        )
        console.error(`Failed to check ${name}:`, err)
      } finally {
        setLoadingItems((items) => items.filter((item) => item !== name))
      }
    },
    [applyItems],
  )

  return {
    unlockItems,
    isCheckingAll,
    loadingItems,
    checkAllMedia,
    checkSingleMedia,
  }
}
