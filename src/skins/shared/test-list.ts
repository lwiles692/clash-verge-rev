export interface TestDelayRequest {
  uid: string
  url: string
  token: number
}

export const beginTestDelay = (
  tokens: Map<string, number>,
  uid: string,
  url: string,
): TestDelayRequest => {
  const token = (tokens.get(uid) ?? 0) + 1
  tokens.set(uid, token)
  return { uid, url, token }
}

export const invalidateTestDelay = (
  tokens: Map<string, number>,
  uid: string,
) => {
  tokens.set(uid, (tokens.get(uid) ?? 0) + 1)
}

export const isTestDelayCurrent = (
  request: TestDelayRequest,
  tokens: ReadonlyMap<string, number>,
  items: readonly { uid: string; url: string }[],
): boolean =>
  tokens.get(request.uid) === request.token &&
  items.some((item) => item.uid === request.uid && item.url === request.url)

export interface TestListCommitState<T> {
  confirmed: T
  inFlight: number
  failed: boolean
}

export const createTestListCommitState = <T>(
  confirmed: T,
): TestListCommitState<T> => ({
  confirmed,
  inFlight: 0,
  failed: false,
})

export const commitTestList = async <T>({
  state,
  next,
  applyOptimistic,
  save,
  revalidate,
}: {
  state: TestListCommitState<T>
  next: T
  applyOptimistic: (list: T) => void
  save: (list: T) => Promise<void>
  revalidate?: () => void
}): Promise<void> => {
  state.inFlight += 1
  applyOptimistic(next)
  try {
    await save(next)
    state.confirmed = next
  } catch (error) {
    state.failed = true
    throw error
  } finally {
    state.inFlight -= 1
    if (state.inFlight === 0 && state.failed) {
      state.failed = false
      applyOptimistic(state.confirmed)
      revalidate?.()
    }
  }
}
