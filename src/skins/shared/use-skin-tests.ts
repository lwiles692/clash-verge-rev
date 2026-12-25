import { nanoid } from 'nanoid'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import apple from '@/assets/image/test/apple.svg?raw'
import github from '@/assets/image/test/github.svg?raw'
import google from '@/assets/image/test/google.svg?raw'
import youtube from '@/assets/image/test/youtube.svg?raw'
import { useVerge } from '@/hooks/use-verge'
import { cmdTestDelay } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'

import {
  beginTestDelay,
  commitTestList,
  createTestListCommitState,
  invalidateTestDelay,
  isTestDelayCurrent,
  type TestListCommitState,
} from './test-list'

export interface SkinTestForm {
  name: string
  icon: string
  url: string
}

export interface SkinTestItem {
  uid: string
  name: string
  icon: string
  url: string
}

const normalize = (item: IVergeTestItem): SkinTestItem => ({
  uid: item.uid ?? nanoid(),
  name: item.name ?? '',
  icon: item.icon ?? '',
  url: item.url ?? '',
})

const DEFAULT_TEST_LIST: SkinTestItem[] = [
  {
    uid: nanoid(),
    name: 'Apple',
    url: 'https://www.apple.com',
    icon: apple,
  },
  {
    uid: nanoid(),
    name: 'GitHub',
    url: 'https://www.github.com',
    icon: github,
  },
  {
    uid: nanoid(),
    name: 'Google',
    url: 'https://www.google.com',
    icon: google,
  },
  {
    uid: nanoid(),
    name: 'YouTube',
    url: 'https://www.youtube.com',
    icon: youtube,
  },
]

const toTestItem = (form: SkinTestForm, uid?: string): SkinTestItem => ({
  uid: uid ?? nanoid(),
  name: form.name,
  icon: form.icon,
  url: form.url,
})

export function useSkinTests() {
  const { verge, mutateVerge, patchVerge } = useVerge()
  const testList = useMemo<SkinTestItem[]>(
    () => (verge?.test_list ?? DEFAULT_TEST_LIST).map(normalize),
    [verge?.test_list],
  )
  const [delays, setDelays] = useState<Record<string, number>>({})
  const [testingAll, setTestingAll] = useState(false)
  const testingAllRef = useRef(false)
  const tokensRef = useRef(new Map<string, number>())
  const testListRef = useRef(testList)
  testListRef.current = testList
  const commitStateRef = useRef<TestListCommitState<SkinTestItem[]> | null>(
    null,
  )
  if (!commitStateRef.current) {
    commitStateRef.current = createTestListCommitState(testList)
  }
  const commitState = commitStateRef.current

  useEffect(() => {
    if (commitState.inFlight === 0) commitState.confirmed = testList
  }, [commitState, testList])

  useEffect(() => {
    if (verge && !verge.test_list) {
      patchVerge({ test_list: DEFAULT_TEST_LIST }).catch(showNotice.error)
    }
  }, [verge, patchVerge])

  const persist = useCallback(
    async (next: SkinTestItem[]) => {
      await commitTestList({
        state: commitState,
        next,
        applyOptimistic: (list) =>
          mutateVerge((prev) => ({ ...prev, test_list: list })),
        save: async (list) => {
          await patchVerge({ test_list: list })
        },
        revalidate: () => mutateVerge(),
      })
    },
    [commitState, mutateVerge, patchVerge],
  )

  const runOne = useCallback(async (item: SkinTestItem) => {
    const request = beginTestDelay(tokensRef.current, item.uid, item.url)
    const isCurrent = () =>
      isTestDelayCurrent(request, tokensRef.current, testListRef.current)
    setDelays((prev) => ({ ...prev, [request.uid]: -2 }))
    try {
      const delay = await cmdTestDelay(request.url)
      if (!isCurrent()) return
      setDelays((prev) => ({ ...prev, [request.uid]: delay }))
    } catch (error) {
      if (!isCurrent()) return
      setDelays((prev) => ({ ...prev, [request.uid]: -1 }))
      showNotice.error(error)
    }
  }, [])

  const testOne = useCallback(
    async (item: SkinTestItem) => {
      await runOne(item)
    },
    [runOne],
  )

  const testAll = useCallback(async () => {
    if (testingAllRef.current) return
    testingAllRef.current = true
    setTestingAll(true)
    try {
      await Promise.all(testListRef.current.map((item) => runOne(item)))
    } finally {
      testingAllRef.current = false
      setTestingAll(false)
    }
  }, [runOne])

  const createTest = useCallback(
    async (form: SkinTestForm) => {
      await persist([...testListRef.current, toTestItem(form)])
    },
    [persist],
  )

  const updateTest = useCallback(
    async (uid: string, patch: SkinTestForm) => {
      const previous = testListRef.current.find((item) => item.uid === uid)
      if (previous && previous.url !== patch.url) {
        invalidateTestDelay(tokensRef.current, uid)
        setDelays((prev) => ({ ...prev, [uid]: -1 }))
      }
      await persist(
        testListRef.current.map((item) =>
          item.uid === uid ? toTestItem(patch, uid) : item,
        ),
      )
    },
    [persist],
  )

  const deleteTest = useCallback(
    async (uid: string) => {
      invalidateTestDelay(tokensRef.current, uid)
      setDelays((prev) => {
        if (!(uid in prev)) return prev
        const next = { ...prev }
        delete next[uid]
        return next
      })
      try {
        await persist(testListRef.current.filter((item) => item.uid !== uid))
      } catch (error) {
        showNotice.error(error)
      }
    },
    [persist],
  )

  const reorderTests = useCallback(
    async (oldIndex: number, newIndex: number) => {
      const items = testListRef.current
      if (
        oldIndex === newIndex ||
        oldIndex < 0 ||
        newIndex < 0 ||
        oldIndex >= items.length ||
        newIndex >= items.length
      ) {
        return
      }
      const next = [...items]
      const [moved] = next.splice(oldIndex, 1)
      next.splice(newIndex, 0, moved)
      try {
        await persist(next)
      } catch (error) {
        showNotice.error(error)
      }
    },
    [persist],
  )

  return {
    testList,
    delays,
    testingAll,
    testOne,
    testAll,
    createTest,
    updateTest,
    deleteTest,
    reorderTests,
  }
}
