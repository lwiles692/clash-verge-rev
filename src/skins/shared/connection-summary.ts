const RECENT_BUCKET_COUNT = 12
const RECENT_WINDOW_MS = 60_000
const TOP_HOST_LIMIT = 5
const REJECT_TARGETS = new Set(['REJECT', 'REJECT-DROP'])
const TIMESTAMP_CACHE_MAX = 2048

const timestampCache = new Map<string, number>()

export const parseTimestampMs = (value: string | undefined): number => {
  if (!value) return 0
  const cached = timestampCache.get(value)
  if (cached !== undefined) return cached
  const parsed = Date.parse(value)
  const result = Number.isNaN(parsed) ? 0 : parsed
  if (timestampCache.size >= TIMESTAMP_CACHE_MAX) {
    timestampCache.clear()
  }
  timestampCache.set(value, result)
  return result
}

export const CONNECTION_BUCKET_MS = RECENT_WINDOW_MS / RECENT_BUCKET_COUNT

interface SkinOutboundBytes {
  proxy: number
  direct: number
  reject: number
}

export interface SkinConnectionSummary {
  activeCount: number
  tcpCount: number
  udpCount: number
  outbound: SkinOutboundBytes
  topHosts: Array<{ host: string; bytes: number }>
  recentCounts: number[]
}

export const EMPTY_CONNECTION_SUMMARY: SkinConnectionSummary = {
  activeCount: 0,
  tcpCount: 0,
  udpCount: 0,
  outbound: { proxy: 0, direct: 0, reject: 0 },
  topHosts: [],
  recentCounts: new Array<number>(RECENT_BUCKET_COUNT).fill(0),
}

type OutboundKind = keyof SkinOutboundBytes

export const classifyConnectionOutbound = (
  chains: readonly string[],
): OutboundKind => {
  let direct = false
  for (const chain of chains) {
    if (REJECT_TARGETS.has(chain)) return 'reject'
    if (chain === 'DIRECT') direct = true
  }
  return direct ? 'direct' : 'proxy'
}

export const connectionHost = (connection: IConnectionsItem): string => {
  const { metadata } = connection
  return (
    metadata.host || metadata.destinationIP || metadata.remoteDestination || ''
  )
}

interface ConnectionSnapshot {
  activeConnections: readonly IConnectionsItem[]
  closedConnections: readonly IConnectionsItem[]
}

export const summarizeConnections = (
  snapshot: ConnectionSnapshot,
  now: number = Date.now(),
): SkinConnectionSummary => {
  const outbound: SkinOutboundBytes = { proxy: 0, direct: 0, reject: 0 }
  const hostBytes = new Map<string, number>()
  const recentCounts = new Array<number>(RECENT_BUCKET_COUNT).fill(0)
  let tcpCount = 0
  let udpCount = 0

  const recordRecent = (connection: IConnectionsItem) => {
    const started = parseTimestampMs(connection.start)
    if (!started) return
    const age = now - started
    if (age < 0 || age >= RECENT_WINDOW_MS) return
    const index =
      RECENT_BUCKET_COUNT - 1 - Math.floor(age / CONNECTION_BUCKET_MS)
    if (index >= 0 && index < RECENT_BUCKET_COUNT) {
      recentCounts[index] += 1
    }
  }

  for (const connection of snapshot.activeConnections) {
    if ((connection.metadata?.network ?? '').toLowerCase() === 'udp') {
      udpCount += 1
    } else {
      tcpCount += 1
    }
    const bytes = (connection.upload ?? 0) + (connection.download ?? 0)
    outbound[classifyConnectionOutbound(connection.chains ?? [])] += bytes
    const host = connectionHost(connection)
    if (host) {
      hostBytes.set(host, (hostBytes.get(host) ?? 0) + bytes)
    }
    recordRecent(connection)
  }

  for (const connection of snapshot.closedConnections) {
    recordRecent(connection)
  }

  const topHosts = Array.from(hostBytes, ([host, bytes]) => ({ host, bytes }))
    .sort((left, right) => right.bytes - left.bytes)
    .slice(0, TOP_HOST_LIMIT)

  return {
    activeCount: snapshot.activeConnections.length,
    tcpCount,
    udpCount,
    outbound,
    topHosts,
    recentCounts,
  }
}
