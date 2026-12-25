import { describe, expect, it } from 'vitest'

import {
  classifyConnectionOutbound,
  connectionHost,
  EMPTY_CONNECTION_SUMMARY,
  parseTimestampMs,
  summarizeConnections,
} from './connection-summary'

type ConnectionOverrides = Partial<Omit<IConnectionsItem, 'metadata'>> & {
  metadata?: Partial<IConnectionsItem['metadata']>
}

const makeConnection = (
  overrides: ConnectionOverrides = {},
): IConnectionsItem => {
  const { metadata, ...rest } = overrides
  return {
    id: 'conn',
    upload: 0,
    download: 0,
    start: '2026-01-01T00:00:00.000Z',
    chains: [],
    rule: '',
    rulePayload: '',
    ...rest,
    metadata: {
      network: 'tcp',
      type: '',
      host: '',
      sourceIP: '127.0.0.1',
      sourcePort: '50000',
      destinationPort: '443',
      ...metadata,
    },
  }
}

describe('classifyConnectionOutbound', () => {
  it('detects reject and direct targets regardless of chain order', () => {
    expect(classifyConnectionOutbound(['REJECT'])).toBe('reject')
    expect(classifyConnectionOutbound(['Node', 'REJECT-DROP'])).toBe('reject')
    expect(classifyConnectionOutbound(['Node', 'DIRECT'])).toBe('direct')
    expect(classifyConnectionOutbound(['DIRECT', 'Node'])).toBe('direct')
    expect(classifyConnectionOutbound(['Node', 'Group'])).toBe('proxy')
    expect(classifyConnectionOutbound([])).toBe('proxy')
  })
})

describe('connectionHost', () => {
  it('prefers the host and falls back to addresses', () => {
    expect(
      connectionHost(makeConnection({ metadata: { host: 'example.com' } })),
    ).toBe('example.com')
    expect(
      connectionHost(
        makeConnection({ metadata: { destinationIP: '1.1.1.1' } }),
      ),
    ).toBe('1.1.1.1')
    expect(connectionHost(makeConnection())).toBe('')
  })
})

describe('summarizeConnections', () => {
  it('returns an empty summary when there is nothing to aggregate', () => {
    expect(
      summarizeConnections({ activeConnections: [], closedConnections: [] }, 0),
    ).toEqual(EMPTY_CONNECTION_SUMMARY)
  })

  it('aggregates protocol, outbound bytes, top hosts and recent buckets', () => {
    const now = Date.parse('2026-01-01T12:00:00.000Z')
    const active = [
      makeConnection({
        id: 'a',
        chains: ['Node', 'Group'],
        metadata: { host: 'api.example.com' },
        upload: 100,
        download: 900,
        start: '2026-01-01T11:59:55.000Z',
      }),
      makeConnection({
        id: 'b',
        chains: ['DIRECT'],
        metadata: { destinationIP: '1.1.1.1', network: 'UDP' },
        upload: 10,
        download: 40,
        start: '2026-01-01T11:59:20.000Z',
      }),
      makeConnection({
        id: 'c',
        chains: ['REJECT'],
        metadata: { host: 'api.example.com' },
        download: 5,
        start: '2025-12-31T23:59:00.000Z',
      }),
    ]
    const closed = [
      makeConnection({
        id: 'd',
        metadata: { host: 'video.example.com' },
        start: '2026-01-01T11:59:59.000Z',
      }),
    ]

    const summary = summarizeConnections(
      { activeConnections: active, closedConnections: closed },
      now,
    )

    expect(summary.activeCount).toBe(3)
    expect(summary.tcpCount).toBe(2)
    expect(summary.udpCount).toBe(1)
    expect(summary.outbound).toEqual({ proxy: 1000, direct: 50, reject: 5 })
    expect(summary.topHosts).toEqual([
      { host: 'api.example.com', bytes: 1005 },
      { host: '1.1.1.1', bytes: 50 },
    ])
    expect(summary.recentCounts).toHaveLength(12)
    expect(summary.recentCounts[11]).toBe(1)
    expect(summary.recentCounts[10]).toBe(1)
    expect(summary.recentCounts[3]).toBe(1)
    expect(
      summary.recentCounts.reduce((total, count) => total + count, 0),
    ).toBe(3)
  })
})

describe('parseTimestampMs', () => {
  it('parses valid ISO timestamps consistently and returns 0 for invalid values', () => {
    const iso = '2026-01-01T12:00:00.000Z'
    const expected = Date.parse(iso)
    expect(parseTimestampMs(iso)).toBe(expected)
    expect(parseTimestampMs(iso)).toBe(expected)
    expect(parseTimestampMs('')).toBe(0)
    expect(parseTimestampMs(undefined)).toBe(0)
    expect(parseTimestampMs('not-a-date')).toBe(0)
  })
})
