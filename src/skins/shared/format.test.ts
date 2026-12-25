import { describe, expect, it } from 'vitest'

import {
  extractRegionCode,
  formatBytes,
  formatLatency,
  formatSpeed,
  formatUptime,
  getLatencyTone,
  type LatencyTone,
} from './format'

describe('formatBytes', () => {
  it('scales bytes with binary units and guards invalid input', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(-5)).toBe('0 B')
    expect(formatBytes(Number.NaN)).toBe('0 B')
    expect(formatBytes(0.5)).toBe('1 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1024 * 1024 * 3)).toBe('3.0 MB')
    expect(formatBytes(1024 ** 6)).toBe('1024.0 PB')
  })
})

describe('formatSpeed', () => {
  it('appends a per-second suffix', () => {
    expect(formatSpeed(0)).toBe('0 B/s')
    expect(formatSpeed(0.2)).toBe('0 B/s')
    expect(formatSpeed(2048)).toBe('2.0 KB/s')
  })
})

describe('formatUptime', () => {
  it('converts milliseconds into zero-padded hours, minutes and seconds', () => {
    expect(formatUptime(0)).toBe('00:00:00')
    expect(formatUptime(-10)).toBe('00:00:00')
    expect(formatUptime(59_900)).toBe('00:00:59')
    expect(formatUptime(60_000)).toBe('00:01:00')
    expect(formatUptime(3_661_000)).toBe('01:01:01')
    expect(formatUptime(90_061_000)).toBe('25:01:01')
  })
})

describe('formatLatency', () => {
  it('maps delay states to labels', () => {
    expect(formatLatency(-1)).toBe('--')
    expect(formatLatency(-2)).toBe('...')
    expect(formatLatency(120)).toBe('120 ms')
    expect(formatLatency(10000, 10000)).toBe('Timeout')
    expect(formatLatency(1e6, 10000)).toBe('Error')
    expect(
      formatLatency(10000, 10000, { timeout: '超时', error: '错误' }),
    ).toBe('超时')
    expect(formatLatency(1e6, 10000, { timeout: '超时', error: '错误' })).toBe(
      '错误',
    )
  })
})

describe('getLatencyTone', () => {
  it('grades measured delays and keeps sentinels apart', () => {
    const tones: LatencyTone[] = [
      getLatencyTone(-1),
      getLatencyTone(-2),
      getLatencyTone(149),
      getLatencyTone(150),
      getLatencyTone(350),
      getLatencyTone(1e6),
    ]
    expect(tones).toEqual([
      'untested',
      'testing',
      'good',
      'fair',
      'poor',
      'bad',
    ])
  })
})

describe('extractRegionCode', () => {
  it('reads flag emoji pairs and latin prefixes', () => {
    expect(extractRegionCode('🇭🇰 Hong Kong 01')).toBe('HK')
    expect(extractRegionCode('🇯🇵Tokyo')).toBe('JP')
    expect(extractRegionCode('us-Los Angeles')).toBe('US')
    expect(extractRegionCode('Singapore 01')).toBe('')
    expect(extractRegionCode('')).toBe('')
  })
})
