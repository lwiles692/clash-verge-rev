import { useCallback, useSyncExternalStore } from 'react'

type ClockListener = () => void

const listeners = new Set<ClockListener>()
let timerId: number | null = null
let currentSecond = Math.floor(Date.now() / 1000) * 1000

const startTimer = () => {
  if (timerId !== null || typeof window === 'undefined') return
  currentSecond = Math.floor(Date.now() / 1000) * 1000
  timerId = window.setInterval(() => {
    currentSecond = Date.now()
    for (const listener of listeners) {
      listener()
    }
  }, 1000)
}

const stopTimerIfIdle = () => {
  if (listeners.size > 0 || timerId === null) return
  window.clearInterval(timerId)
  timerId = null
}

const subscribe = (listener: ClockListener) => {
  listeners.add(listener)
  startTimer()
  return () => {
    listeners.delete(listener)
    stopTimerIfIdle()
  }
}

const noopSubscribe = () => () => {}

const getSnapshot = () => currentSecond

export const useSecondClock = (enabled: boolean) => {
  const sub = useCallback(
    (listener: ClockListener) =>
      enabled ? subscribe(listener) : noopSubscribe(),
    [enabled],
  )
  return useSyncExternalStore(sub, getSnapshot, getSnapshot)
}
