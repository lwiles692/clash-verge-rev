import { classifyDelay, DEFAULT_DELAY_TIMEOUT } from '@/utils/delay'

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

export type LatencyTone =
  | 'untested'
  | 'testing'
  | 'good'
  | 'fair'
  | 'poor'
  | 'bad'

export const formatBytes = (bytes: number, digits = 1): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B'
  }
  const exponent = Math.max(
    0,
    Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      BYTE_UNITS.length - 1,
    ),
  )
  const value = bytes / 1024 ** exponent
  return `${value.toFixed(exponent === 0 ? 0 : digits)} ${BYTE_UNITS[exponent]}`
}

export const formatSpeed = (bytesPerSecond: number): string =>
  `${formatBytes(bytesPerSecond)}/s`

export const formatUptime = (uptimeMs: number): string => {
  if (!Number.isFinite(uptimeMs) || uptimeMs <= 0) {
    return '00:00:00'
  }
  const total = Math.floor(uptimeMs / 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
}

export const formatLatency = (
  delayMs: number,
  timeout: number = DEFAULT_DELAY_TIMEOUT,
  labels: { timeout: string; error: string } = {
    timeout: 'Timeout',
    error: 'Error',
  },
): string => {
  switch (classifyDelay(delayMs, timeout)) {
    case 'measured':
      return `${delayMs} ms`
    case 'testing':
      return '...'
    case 'timeout':
      return labels.timeout
    case 'error':
      return labels.error
    default:
      return '--'
  }
}

export const getLatencyTone = (
  delayMs: number,
  timeout: number = DEFAULT_DELAY_TIMEOUT,
): LatencyTone => {
  switch (classifyDelay(delayMs, timeout)) {
    case 'measured':
      if (delayMs < 150) return 'good'
      return delayMs < 350 ? 'fair' : 'poor'
    case 'testing':
      return 'testing'
    case 'timeout':
    case 'error':
      return 'bad'
    default:
      return 'untested'
  }
}

const REGIONAL_INDICATOR_START = 0x1f1e6
const REGIONAL_INDICATOR_END = 0x1f1ff
const LATIN_PREFIX = /^[A-Za-z]{2}(?![A-Za-z])/

export const extractRegionCode = (name: string): string => {
  const characters = Array.from(name.trim())
  const first = characters[0]?.codePointAt(0) ?? 0
  const second = characters[1]?.codePointAt(0) ?? 0
  if (
    first >= REGIONAL_INDICATOR_START &&
    first <= REGIONAL_INDICATOR_END &&
    second >= REGIONAL_INDICATOR_START &&
    second <= REGIONAL_INDICATOR_END
  ) {
    return String.fromCharCode(
      first - REGIONAL_INDICATOR_START + 65,
      second - REGIONAL_INDICATOR_START + 65,
    )
  }
  return LATIN_PREFIX.exec(characters.join(''))?.[0].toUpperCase() ?? ''
}
