import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { Rule } from 'tauri-plugin-mihomo-api'

import { parseTimestampMs } from '@/skins/shared/connection-summary'
import { formatSpeed } from '@/skins/shared/format'
import { isValidUrl } from '@/utils/network'

export const useSurgeChinese = () => {
  const { i18n } = useTranslation()
  return (i18n.language ?? '').toLowerCase().startsWith('zh')
}

export const useSurgeText = () => {
  const zh = useSurgeChinese()
  return useCallback(
    (chinese: string, english: string) => (zh ? chinese : english),
    [zh],
  )
}

export const splitSpeed = (bytesPerSecond: number) => {
  const [value, unit] = formatSpeed(bytesPerSecond).split(' ')
  return { value, unit }
}

export const formatCompactCount = (value: number): string => {
  if (!Number.isFinite(value) || value < 0) return '0'
  if (value < 1000) return String(Math.round(value))
  if (value < 1_000_000) return `${(value / 1000).toFixed(1)}k`
  return `${(value / 1_000_000).toFixed(1)}m`
}

export const formatRelativeSeconds = (
  seconds: number | null | undefined,
  zh: boolean,
): string => {
  if (!seconds) return '--'
  const elapsedMs = Date.now() - seconds * 1000
  if (elapsedMs < 60_000) return zh ? '刚刚' : 'just now'
  const minutes = Math.floor(elapsedMs / 60_000)
  if (minutes < 60) return zh ? `${minutes} 分钟前` : `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return zh ? `${hours} 小时前` : `${hours}h ago`
  const days = Math.floor(hours / 24)
  return zh ? `${days} 天前` : `${days}d ago`
}

export const formatDuration = (
  startIso: string,
  now: number = Date.now(),
): string => {
  const started = parseTimestampMs(startIso)
  if (!started) return '--'
  const totalSeconds = Math.max(0, Math.floor((now - started) / 1000))
  const pad = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

export const formatClockTime = (value: string | null | undefined): string => {
  if (!value) return '--'
  const parsed = value.includes('T') ? Date.parse(value) : Number.NaN
  if (!Number.isNaN(parsed)) {
    const date = new Date(parsed)
    const pad = (part: number) => String(part).padStart(2, '0')
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  }
  const timeMatch = /(\d{2}:\d{2}:\d{2})/.exec(value)
  return timeMatch ? timeMatch[1] : value
}

export interface SkinQuota {
  used: number
  total: number
  percent: number
  expireDays: number | null
}

export const profileQuota = (
  item: IProfileItem | undefined,
): SkinQuota | null => {
  const extra = item?.extra
  if (!extra?.total || extra.total <= 0) return null
  const used = (extra.upload ?? 0) + (extra.download ?? 0)
  const percent = Math.min(100, Math.round((used / extra.total) * 100))
  const expireDays = extra.expire
    ? Math.max(0, Math.ceil((extra.expire * 1000 - Date.now()) / 86_400_000))
    : null
  return { used, total: extra.total, percent, expireDays }
}

export const profileHost = (item: IProfileItem): string => {
  if (item.type === 'remote' && item.url) {
    return isValidUrl(item.url) ? new URL(item.url).host : '--'
  }
  return item.file || item.name || '--'
}

export const initialsOf = (name: string): string => {
  const characters = Array.from(name.trim())
  const latin = characters.filter((character) => /[A-Za-z0-9]/.test(character))
  const source = latin.length >= 2 ? latin : characters
  return source.slice(0, 2).join('').toUpperCase() || '--'
}

export type UnlockTone = 'unlocked' | 'partial' | 'failed' | 'pending'

export const unlockTone = (status: string): UnlockTone => {
  const value = status.trim()
  if (value === 'Pending') return 'pending'
  if (value === 'Yes') return 'unlocked'
  if (
    value === 'Originals Only' ||
    value === 'Soon' ||
    value === 'Risky' ||
    value === 'Completed'
  ) {
    return 'partial'
  }
  return 'failed'
}

const RULE_TYPE_LABELS: Record<string, string> = {
  Domain: 'DOMAIN',
  DomainSuffix: 'DOMAIN-SUFFIX',
  DomainKeyword: 'DOMAIN-KEYWORD',
  DomainRegex: 'DOMAIN-REGEX',
  DomainWildcard: 'DOMAIN-WILDCARD',
  GeoSite: 'GEOSITE',
  GeoIP: 'GEOIP',
  SrcGeoIP: 'SRC-GEOIP',
  IPASN: 'IP-ASN',
  SrcIPASN: 'SRC-IP-ASN',
  IPCIDR: 'IP-CIDR',
  SrcIPCIDR: 'SRC-IP-CIDR',
  IPSuffix: 'IP-SUFFIX',
  SrcIPSuffix: 'SRC-IP-SUFFIX',
  SrcPort: 'SRC-PORT',
  DstPort: 'DST-PORT',
  InPort: 'IN-PORT',
  DSCP: 'DSCP',
  InUser: 'IN-USER',
  InName: 'IN-NAME',
  InType: 'IN-TYPE',
  ProcessName: 'PROCESS-NAME',
  ProcessPath: 'PROCESS-PATH',
  ProcessNameRegex: 'PROCESS-NAME-REGEX',
  ProcessPathRegex: 'PROCESS-PATH-REGEX',
  ProcessNameWildcard: 'PROCESS-NAME-WILDCARD',
  ProcessPathWildcard: 'PROCESS-PATH-WILDCARD',
  Match: 'MATCH',
  RuleSet: 'RULE-SET',
  Network: 'NETWORK',
  Uid: 'UID',
  SubRules: 'SUB-RULES',
  AND: 'AND',
  OR: 'OR',
  NOT: 'NOT',
}

export const ruleTypeLabel = (type: Rule['type']): string => {
  if (typeof type === 'string') {
    return RULE_TYPE_LABELS[type] ?? type.toUpperCase()
  }
  return type.Unknown
}

export const ruleBucket = (label: string): string => {
  if (label.startsWith('DOMAIN')) return 'DOMAIN'
  if (label === 'RULE-SET') return 'RULE-SET'
  if (label.includes('IP-CIDR')) return 'IP-CIDR'
  if (label === 'GEOSITE') return 'GEOSITE'
  if (label.includes('GEOIP')) return 'GEOIP'
  if (label === 'MATCH') return 'MATCH'
  return label
}

export const connectionTarget = (connection: IConnectionsItem): string => {
  const host =
    connection.metadata.host ||
    connection.metadata.destinationIP ||
    connection.metadata.remoteDestination ||
    ''
  const port = connection.metadata.destinationPort
  return port ? `${host}:${port}` : host
}

export const reverseChains = (chains: readonly string[]): string[] =>
  [...chains].reverse()

export const routeChainLabel = (chains: readonly string[]): string =>
  chains.length > 0 ? reverseChains(chains).join(' → ') : 'DIRECT'
