import { useCallback, useRef, useState } from 'react'

import { useSystemProxyState } from '@/hooks/use-system-proxy-state'

export const useOptimisticSystemProxy = () => {
  const { indicator, toggleSystemProxy } = useSystemProxyState()
  const [optimistic, setOptimistic] = useState<boolean | null>(null)
  const requestIdRef = useRef(0)

  const toggle = useCallback(
    async (enabled: boolean) => {
      const id = ++requestIdRef.current
      setOptimistic(enabled)
      try {
        await toggleSystemProxy(enabled)
      } finally {
        if (requestIdRef.current === id) {
          setOptimistic(null)
        }
      }
    },
    [toggleSystemProxy],
  )

  return {
    enabled: optimistic ?? indicator,
    toggleSystemProxy: toggle,
  }
}
