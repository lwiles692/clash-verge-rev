import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from 'react'

import { useLocalStorage } from '@/hooks/use-local-storage'
import { getIpInfo } from '@/services/api'
import { useQuery } from '@/services/query-client'

const IP_REFRESH_SECONDS = 300
const COUNTDOWN_TICK_INTERVAL = 5_000
const IP_INFO_CACHE_KEY = 'cv_ip_info_cache'

export type IpInfoCountdown =
  | { type: 'countdown'; remainingSeconds: number }
  | { type: 'revalidating' }

export const getCountryFlag = (countryCode?: string): string => {
  if (!countryCode) return ''
  return String.fromCodePoint(
    ...countryCode
      .toUpperCase()
      .split('')
      .map((char) => 127397 + char.charCodeAt(0)),
  )
}

export function useSkinIpInfo(enabled: boolean) {
  const [showIp, setShowIp] = useState(false)
  const [autoRefresh, setAutoRefresh] = useLocalStorage(
    'ip-info-auto-refresh',
    true,
  )
  const appWindow = useMemo(() => getCurrentWebviewWindow(), [])
  const [countdown, setCountdown] = useState<IpInfoCountdown>({
    type: 'countdown',
    remainingSeconds: IP_REFRESH_SECONDS,
  })

  const {
    data: ipInfo,
    error,
    isLoading,
    refetch: refresh,
  } = useQuery({
    queryKey: [IP_INFO_CACHE_KEY],
    queryFn: getIpInfo,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    retryDelay: 30_000,
  })

  const onCountdownTick = useEffectEvent(async () => {
    const ts = ipInfo?.lastFetchTs
    if (!ts) return

    const elapsed = Math.floor((Date.now() - ts) / 1000)
    const remaining = IP_REFRESH_SECONDS - elapsed

    if (remaining > 0) {
      setCountdown({ type: 'countdown', remainingSeconds: remaining })
      return
    }

    if (countdown.type === 'revalidating' || !navigator.onLine) return
    if (!(await appWindow.isVisible())) return

    setCountdown({ type: 'revalidating' })
    try {
      await refresh()
    } finally {
      setCountdown({
        type: 'countdown',
        remainingSeconds: IP_REFRESH_SECONDS,
      })
    }
  })

  useEffect(() => {
    if (!enabled || !autoRefresh) return
    const timer = window.setInterval(onCountdownTick, COUNTDOWN_TICK_INTERVAL)
    return () => window.clearInterval(timer)
  }, [enabled, autoRefresh])

  const toggleShowIp = useCallback(() => setShowIp((prev) => !prev), [])

  return {
    ipInfo,
    error,
    isLoading,
    refresh,
    showIp,
    toggleShowIp,
    autoRefresh,
    setAutoRefresh,
    countdown,
  }
}
