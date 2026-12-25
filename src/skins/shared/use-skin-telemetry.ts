import { useEffect, useMemo, useState } from 'react'

import { useConnectionData } from '@/hooks/use-connection-data'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { useTrafficMonitorEnhanced } from '@/hooks/use-traffic-monitor'

import {
  CONNECTION_BUCKET_MS,
  EMPTY_CONNECTION_SUMMARY,
  summarizeConnections,
} from './connection-summary'
import { useSkinPageVisible } from './use-skin-active'

export type SkinTrafficRange = '1m' | '5m' | '1h'

const TRAFFIC_RANGE_MINUTES: Record<SkinTrafficRange, number> = {
  '1m': 1,
  '5m': 5,
  '1h': 60,
}

const EMPTY_TRAFFIC = { up: 0, down: 0, upTotal: 0, downTotal: 0 }
const EMPTY_HISTORY: ITrafficDataPoint[] = []

export const useSkinTrafficTelemetry = (enabled = true) => {
  const pageVisible = useSkinPageVisible()
  const active = enabled && pageVisible

  const { response: trafficResponse } = useTrafficData({ enabled: active })
  const traffic = active
    ? (trafficResponse.data ?? EMPTY_TRAFFIC)
    : EMPTY_TRAFFIC

  const [trafficRange, setTrafficRange] = useState<SkinTrafficRange>('1m')
  const [trafficHistory, setTrafficHistory] =
    useState<ITrafficDataPoint[]>(EMPTY_HISTORY)

  const { requestRange } = useTrafficMonitorEnhanced({
    enabled: active,
    onSnapshot: (message) => setTrafficHistory(message.dataPoints),
  })

  useEffect(() => {
    if (!active) return
    requestRange(TRAFFIC_RANGE_MINUTES[trafficRange])
  }, [active, requestRange, trafficRange])

  const trafficPeak = useMemo(() => {
    let down = 0
    let up = 0
    for (let i = 0; i < trafficHistory.length; i += 1) {
      const point = trafficHistory[i]
      if (point.down > down) down = point.down
      if (point.up > up) up = point.up
    }
    return { down, up }
  }, [trafficHistory])

  return {
    traffic,
    trafficRange,
    setTrafficRange,
    trafficHistory,
    trafficPeak,
  }
}

export const useSkinConnectionSummary = (enabled = true) => {
  const pageVisible = useSkinPageVisible()
  const active = enabled && pageVisible

  const { response: connectionResponse } = useConnectionData({
    enabled: active,
  })
  const connectionData = connectionResponse.data
  const [connectionClock, setConnectionClock] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(
      () => setConnectionClock(Date.now()),
      CONNECTION_BUCKET_MS,
    )
    return () => window.clearInterval(timer)
  }, [active])

  return useMemo(
    () =>
      active
        ? summarizeConnections(connectionData, connectionClock)
        : EMPTY_CONNECTION_SUMMARY,
    [active, connectionClock, connectionData],
  )
}
