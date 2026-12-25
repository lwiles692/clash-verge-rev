import { useEffect, useState } from 'react'

import { getAppUptime, type RunState, type RunningMode } from '@/services/cmds'
import { useQuery } from '@/services/query-client'
import { useAppReads, useRunState } from '@/store/app-store-context'

const appUptimeQueryKey = ['appUptime'] as const

/** Fail closed until the first snapshot so TUN never flashes as available. */
const unknownRunState: RunState = {
  mode: 'NotRunning',
  service: 'unknown',
  serviceUnavailableReason: null,
  pendingAction: null,
  sidecarAllowed: false,
  isAdmin: false,
  opInFlight: false,
  serviceUsable: false,
  tunCapable: false,
  serviceNeedsAttention: false,
}

export function useSystemState() {
  const { readRunState } = useAppReads()
  const snapshot = useRunState()
  const runState = snapshot ?? unknownRunState

  return {
    runState,
    runningMode: runState.mode as RunningMode,
    isAdminMode: runState.isAdmin,
    isSidecarMode: runState.mode === 'Sidecar',
    isServiceMode: runState.mode === 'Service',
    isTunModeAvailable: runState.tunCapable,
    serviceNeedsAttention: runState.serviceNeedsAttention,
    mutateSystemState: readRunState,
    isLoading: snapshot == null,
  }
}

export function useAppUptime(enabled = true) {
  const { data: sample } = useQuery({
    queryKey: appUptimeQueryKey,
    queryFn: async () => ({
      baseMs: await getAppUptime(),
      capturedAt: Date.now(),
    }),
    enabled,
    refetchInterval: enabled ? 15000 : false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  })

  const [now, setNow] = useState(Date.now)
  const running = enabled && sample != null && sample.baseMs > 0
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running])

  return running ? sample.baseMs + Math.max(0, now - sample.capturedAt) : 0
}
