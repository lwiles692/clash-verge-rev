import { describe, expect, it } from 'vitest'

import {
  deleteProfilesSequentially,
  isProfileDeleteProtectedError,
  PROFILE_DELETE_PROTECTED_CODE,
  type BatchDeleteOutcome,
} from './profile-batch-delete'

const collect = () => {
  const called: string[] = []
  return {
    called,
    deleteOne: async (uid: string): Promise<BatchDeleteOutcome> => {
      called.push(uid)
      return 'deleted'
    },
  }
}

describe('deleteProfilesSequentially', () => {
  it('skips the active profile and deletes the rest', async () => {
    const { called, deleteOne } = collect()
    const result = await deleteProfilesSequentially({
      uids: ['active', 'b', 'c'],
      isProtected: (uid) => uid === 'active',
      deleteOne,
    })

    expect(called).toEqual(['b', 'c'])
    expect(result).toEqual({
      deleted: ['b', 'c'],
      skipped: ['active'],
      failed: false,
      error: undefined,
    })
  })

  it('skips a profile activated before its turn and keeps deleting the rest', async () => {
    let current = 'a'
    const called: string[] = []
    const result = await deleteProfilesSequentially({
      uids: ['a', 'b', 'c'],
      isProtected: (uid) => uid === current,
      deleteOne: async (uid) => {
        called.push(uid)
        if (uid === 'b') current = 'c'
        return 'deleted'
      },
    })

    expect(called).toEqual(['b'])
    expect(result.deleted).toEqual(['b'])
    expect(result.skipped).toEqual(['a', 'c'])
    expect(result.failed).toBe(false)
  })

  it('stops the batch when the protection check throws', async () => {
    const called: string[] = []
    const failure = new Error('profiles read failed')
    const result = await deleteProfilesSequentially({
      uids: ['a', 'b'],
      isProtected: async () => {
        throw failure
      },
      deleteOne: async (uid) => {
        called.push(uid)
        return 'deleted'
      },
    })

    expect(called).toEqual([])
    expect(result.deleted).toEqual([])
    expect(result.failed).toBe(true)
    expect(result.error).toBe(failure)
  })

  it('skips a profile that became the pending switch target during the check', async () => {
    let pending: string | null = null
    const called: string[] = []
    const result = await deleteProfilesSequentially({
      uids: ['a', 'b'],
      isProtected: async (uid) => {
        await Promise.resolve()
        if (uid === 'a') pending = 'b'
        return uid === pending
      },
      deleteOne: async (uid) => {
        called.push(uid)
        return 'deleted'
      },
    })

    expect(called).toEqual(['a'])
    expect(result.deleted).toEqual(['a'])
    expect(result.skipped).toEqual(['b'])
    expect(result.failed).toBe(false)
  })

  it('classifies a backend-protected delete as skipped and continues', async () => {
    const called: string[] = []
    const result = await deleteProfilesSequentially({
      uids: ['a', 'b', 'c'],
      isProtected: () => false,
      deleteOne: async (uid) => {
        called.push(uid)
        return uid === 'b' ? 'protected' : 'deleted'
      },
    })

    expect(called).toEqual(['a', 'b', 'c'])
    expect(result.deleted).toEqual(['a', 'c'])
    expect(result.skipped).toEqual(['b'])
    expect(result.failed).toBe(false)
  })

  it('awaits the protection check before every single delete', async () => {
    const order: string[] = []
    await deleteProfilesSequentially({
      uids: ['a', 'b'],
      isProtected: async (uid) => {
        order.push(`check:${uid}`)
        return false
      },
      deleteOne: async (uid) => {
        order.push(`delete:${uid}`)
        return 'deleted'
      },
    })

    expect(order).toEqual(['check:a', 'delete:a', 'check:b', 'delete:b'])
  })

  it('stops at the first unsuccessful delete', async () => {
    const called: string[] = []
    const result = await deleteProfilesSequentially({
      uids: ['a', 'b', 'c'],
      isProtected: () => false,
      deleteOne: async (uid) => {
        called.push(uid)
        return uid === 'b' ? 'failed' : 'deleted'
      },
    })

    expect(called).toEqual(['a', 'b'])
    expect(result.deleted).toEqual(['a'])
    expect(result.failed).toBe(true)
  })

  it('reports the error that interrupted the batch', async () => {
    const failure = new Error('delete failed')
    const result = await deleteProfilesSequentially({
      uids: ['a', 'b'],
      isProtected: () => false,
      deleteOne: async (uid) => {
        if (uid === 'b') throw failure
        return 'deleted'
      },
    })

    expect(result.deleted).toEqual(['a'])
    expect(result.failed).toBe(true)
    expect(result.error).toBe(failure)
  })

  it('ignores empty ids', async () => {
    const { called, deleteOne } = collect()
    const result = await deleteProfilesSequentially({
      uids: ['', 'a'],
      isProtected: () => false,
      deleteOne,
    })

    expect(called).toEqual(['a'])
    expect(result.deleted).toEqual(['a'])
  })
})

describe('isProfileDeleteProtectedError', () => {
  it('matches only the protected command failure', () => {
    expect(
      isProfileDeleteProtectedError({ code: PROFILE_DELETE_PROTECTED_CODE }),
    ).toBe(true)
    expect(
      isProfileDeleteProtectedError({ code: 'PROFILE_DELETE_FAILED' }),
    ).toBe(false)
    expect(isProfileDeleteProtectedError(new Error('nope'))).toBe(false)
    expect(isProfileDeleteProtectedError(null)).toBe(false)
  })
})
