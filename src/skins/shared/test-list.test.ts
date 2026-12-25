import { describe, expect, it } from 'vitest'

import {
  beginTestDelay,
  commitTestList,
  createTestListCommitState,
  invalidateTestDelay,
  isTestDelayCurrent,
} from './test-list'

const ITEM = { uid: 'a', url: 'https://old.example' }

describe('isTestDelayCurrent', () => {
  it('accepts the latest request for an unchanged item', () => {
    const tokens = new Map<string, number>()
    const request = beginTestDelay(tokens, ITEM.uid, ITEM.url)

    expect(isTestDelayCurrent(request, tokens, [ITEM])).toBe(true)
  })

  it('discards a delay whose url no longer matches the item', () => {
    const tokens = new Map<string, number>()
    const request = beginTestDelay(tokens, ITEM.uid, ITEM.url)

    expect(
      isTestDelayCurrent(request, tokens, [
        { uid: ITEM.uid, url: 'https://new.example' },
      ]),
    ).toBe(false)
  })

  it('discards a delay after the url edit invalidated the request', () => {
    const tokens = new Map<string, number>()
    const request = beginTestDelay(tokens, ITEM.uid, ITEM.url)
    invalidateTestDelay(tokens, ITEM.uid)

    expect(isTestDelayCurrent(request, tokens, [ITEM])).toBe(false)
  })

  it('discards a delay for a deleted item', () => {
    const tokens = new Map<string, number>()
    const request = beginTestDelay(tokens, ITEM.uid, ITEM.url)

    expect(isTestDelayCurrent(request, tokens, [])).toBe(false)
  })

  it('discards an older request when a newer one starts for the same uid', () => {
    const tokens = new Map<string, number>()
    const first = beginTestDelay(tokens, ITEM.uid, ITEM.url)
    const second = beginTestDelay(tokens, ITEM.uid, ITEM.url)

    expect(isTestDelayCurrent(first, tokens, [ITEM])).toBe(false)
    expect(isTestDelayCurrent(second, tokens, [ITEM])).toBe(true)
  })

  it('keeps requests for different uids independent', () => {
    const tokens = new Map<string, number>()
    const first = beginTestDelay(tokens, 'a', ITEM.url)
    beginTestDelay(tokens, 'b', ITEM.url)

    expect(isTestDelayCurrent(first, tokens, [ITEM])).toBe(true)
  })
})

describe('commitTestList', () => {
  it('applies the optimistic list and saves it', async () => {
    const applied: number[][] = []
    const saved: number[][] = []
    const state = createTestListCommitState([1])
    await commitTestList({
      state,
      next: [2],
      applyOptimistic: (list) => applied.push(list),
      save: async (list) => {
        saved.push(list)
      },
    })

    expect(applied).toEqual([[2]])
    expect(saved).toEqual([[2]])
    expect(state.confirmed).toEqual([2])
  })

  it('restores the confirmed list and rejects when the save fails', async () => {
    const failure = new Error('patch failed')
    const applied: number[][] = []
    const revalidated: number[] = []
    const state = createTestListCommitState([1])

    await expect(
      commitTestList({
        state,
        next: [2],
        applyOptimistic: (list) => applied.push(list),
        save: async () => {
          throw failure
        },
        revalidate: () => revalidated.push(1),
      }),
    ).rejects.toBe(failure)

    expect(applied).toEqual([[2], [1]])
    expect(revalidated).toHaveLength(1)
    expect(state.confirmed).toEqual([1])
  })

  it('rolls back consecutive failed saves to the last confirmed list', async () => {
    const confirmed = ['A', 'B', 'C']
    const state = createTestListCommitState(confirmed)
    const applied: string[][] = []
    let revalidated = 0
    const applyOptimistic = (list: string[]) => applied.push(list)
    const fail = async () => {
      throw new Error('patch failed')
    }
    const revalidate = () => {
      revalidated += 1
    }

    const deleteA = expect(
      commitTestList({
        state,
        next: ['B', 'C'],
        applyOptimistic,
        save: fail,
        revalidate,
      }),
    ).rejects.toThrow()
    const deleteB = expect(
      commitTestList({
        state,
        next: ['C'],
        applyOptimistic,
        save: fail,
        revalidate,
      }),
    ).rejects.toThrow()

    expect(applied).toEqual([['B', 'C'], ['C']])
    await deleteA
    await deleteB

    expect(applied[applied.length - 1]).toEqual(['A', 'B', 'C'])
    expect(state.confirmed).toEqual(['A', 'B', 'C'])
    expect(revalidated).toBe(1)
  })

  it('keeps the successful list when a later overlapping save fails', async () => {
    const state = createTestListCommitState(['A', 'B', 'C'])
    const applied: string[][] = []
    const applyOptimistic = (list: string[]) => applied.push(list)

    const deleteA = commitTestList({
      state,
      next: ['B', 'C'],
      applyOptimistic,
      save: async () => {},
    })
    const deleteB = expect(
      commitTestList({
        state,
        next: ['C'],
        applyOptimistic,
        save: async () => {
          throw new Error('patch failed')
        },
      }),
    ).rejects.toThrow()

    await deleteA
    await deleteB

    expect(state.confirmed).toEqual(['B', 'C'])
    expect(applied[applied.length - 1]).toEqual(['B', 'C'])
  })
})
