import { useEffect, useMemo, useState } from 'react'

import { useClashInfo } from '@/hooks/use-clash'
import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useDisplayedMixedPort } from '@/hooks/use-displayed-mixed-port'
import { useMemoryData } from '@/hooks/use-memory-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useSystemProxyState } from '@/hooks/use-system-proxy-state'
import { useAppUptime, useSystemState } from '@/hooks/use-system-state'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { useTrafficMonitorEnhanced } from '@/hooks/use-traffic-monitor'
import { useVerge } from '@/hooks/use-verge'
import { useVisibility } from '@/hooks/use-visibility'

import {
  CONNECTION_BUCKET_MS,
  EMPTY_CONNECTION_SUMMARY,
  summarizeConnections,
} from './connection-summary'

export type SkinTrafficRange = '1m' | '5m' | '1h'

export interface SkinTelemetryOptions {
  enabled?: boolean
  includeTraffic?: boolean
  includeMemory?: boolean
  includeConnections?: boolean
  includeTrafficHistory?: boolean
  includeUptime?: boolean
}

const TRAFFIC_RANGE_MINUTES: Record<SkinTrafficRange, number> = {
  '1m': 1,
  '5m': 5,
  '1h': 60,
}

const EMPTY_TRAFFIC = { up: 0, down: 0, upTotal: 0, downTotal: 0 }
const EMPTY_MEMORY = { inuse: 0 }
const EMPTY_HISTORY: ITrafficDataPoint[] = []

export const useSkinTelemetry = (options: SkinTelemetryOptions = {}) => {
  const enabled = options.enabled ?? true
  const includeTraffic = options.includeTraffic ?? true
  const includeMemory = options.includeMemory ?? false
  const includeConnections = options.includeConnections ?? false
  const includeTrafficHistory = options.includeTrafficHistory ?? false
  const includeUptime = options.includeUptime ?? false

  const pageVisible = useVisibility()
  const active = enabled && pageVisible

  const trafficEnabled = active && (includeTraffic || includeTrafficHistory)
  const { response: trafficResponse } = useTrafficData({
    enabled: trafficEnabled,
  })
  const traffic = trafficEnabled
    ? (trafficResponse.data ?? EMPTY_TRAFFIC)
    : EMPTY_TRAFFIC

  const { response: memoryResponse } = useMemoryData({
    enabled: active && includeMemory,
  })
  const memory =
    active && includeMemory
      ? (memoryResponse.data ?? EMPTY_MEMORY)
      : EMPTY_MEMORY

  const historyEnabled = active && includeTrafficHistory
  const [trafficRange, setTrafficRange] = useState<SkinTrafficRange>('1m')
  const [trafficHistory, setTrafficHistory] =
    useState<ITrafficDataPoint[]>(EMPTY_HISTORY)
  const { requestRange } = useTrafficMonitorEnhanced({
    enabled: historyEnabled,
    onSnapshot: (message) => setTrafficHistory(message.dataPoints),
  })

  useEffect(() => {
    if (!historyEnabled) return
    requestRange(TRAFFIC_RANGE_MINUTES[trafficRange])
  }, [historyEnabled, requestRange, trafficRange])

  const trafficPeak = useMemo(() => {
    let down = 0
    let up = 0
    for (const point of trafficHistory) {
      down = Math.max(down, point.down)
      up = Math.max(up, point.up)
    }
    return { down, up }
  }, [trafficHistory])

  const connectionsEnabled = active && includeConnections
  const { response: connectionResponse } = useConnectionData({
    enabled: connectionsEnabled,
  })
  const connectionData = connectionResponse.data
  const [connectionClock, setConnectionClock] = useState(() => Date.now())

  useEffect(() => {
    if (!connectionsEnabled) return
    const timer = setInterval(
      () => setConnectionClock(Date.now()),
      CONNECTION_BUCKET_MS,
    )
    return () => clearInterval(timer)
  }, [connectionsEnabled])

  const connections = useMemo(
    () =>
      connectionsEnabled
        ? summarizeConnections(connectionData, connectionClock)
        : EMPTY_CONNECTION_SUMMARY,
    [connectionClock, connectionData, connectionsEnabled],
  )

  const uptimeMs = useAppUptime(active && includeUptime)
  const systemState = useSystemState()
  const { clashInfo } = useClashInfo()
  const mixedPort = useDisplayedMixedPort()
  const { indicator, toggleSystemProxy } = useSystemProxyState()
  const { verge, patchVerge } = useVerge()
  const { currentMode, isPending, onChangeMode } = useClashModeController()
  const { current: activeProfile, profiles } = useProfiles()

  const tunEnabled = verge?.enable_tun_mode ?? false
  const setTunEnabled = (nextEnabled: boolean) =>
    patchVerge({ enable_tun_mode: nextEnabled })

  return {
    traffic,
    trafficRange,
    setTrafficRange,
    trafficHistory,
    trafficPeak,
    connections,
    memory,
    uptimeMs,
    runningMode: systemState.runningMode,
    isServiceMode: systemState.isServiceMode,
    isAdminMode: systemState.isAdminMode,
    isTunModeAvailable: systemState.isTunModeAvailable,
    isSystemStateLoading: systemState.isLoading,
    tunEnabled,
    setTunEnabled,
    clashInfo,
    mixedPort,
    systemProxyEnabled: indicator,
    toggleSystemProxy,
    currentMode,
    isClashModePending: isPending,
    onChangeMode,
    activeProfile,
    profiles,
  }
}
