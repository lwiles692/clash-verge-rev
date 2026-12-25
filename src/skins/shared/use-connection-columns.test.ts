import { describe, expect, it } from 'vitest'

import {
  clampColumnWidth,
  reconcileColumnOrder,
  resetColumnPreferences,
  resolveColumnWidth,
  toggleColumnVisibility,
  type SkinConnectionColumn,
} from './use-connection-columns'

const COLUMNS: SkinConnectionColumn[] = [
  { id: 'host', defaultVisible: true },
  { id: 'chains', defaultVisible: true },
  { id: 'rule', defaultVisible: false },
]

describe('reconcileColumnOrder', () => {
  it('keeps a stored order that matches known ids', () => {
    expect(
      reconcileColumnOrder(
        ['rule', 'host', 'chains'],
        ['host', 'chains', 'rule'],
      ),
    ).toEqual(['rule', 'host', 'chains'])
  })

  it('drops removed ids and appends newly added ids', () => {
    expect(
      reconcileColumnOrder(
        ['removed', 'rule', 'host'],
        ['host', 'chains', 'rule'],
      ),
    ).toEqual(['rule', 'host', 'chains'])
  })

  it('falls back to the base order when nothing is stored', () => {
    expect(reconcileColumnOrder([], ['host', 'chains', 'rule'])).toEqual([
      'host',
      'chains',
      'rule',
    ])
  })

  it('ignores duplicates in the stored order', () => {
    expect(
      reconcileColumnOrder(
        ['host', 'host', 'rule'],
        ['host', 'chains', 'rule'],
      ),
    ).toEqual(['host', 'rule', 'chains'])
  })
})

describe('toggleColumnVisibility', () => {
  it('hides a column when others stay visible', () => {
    expect(toggleColumnVisibility({}, COLUMNS, 'host', false)).toEqual({
      host: false,
    })
  })

  it('refuses to hide the last visible column', () => {
    const visibility = { chains: false }
    expect(toggleColumnVisibility(visibility, COLUMNS, 'host', false)).toEqual({
      chains: false,
    })
  })

  it('treats defaultVisible false columns as hidden', () => {
    const visibility = { host: false, chains: false }
    expect(toggleColumnVisibility(visibility, COLUMNS, 'rule', true)).toEqual({
      host: false,
      chains: false,
      rule: true,
    })
  })

  it('keeps the stored object when the toggle changes nothing', () => {
    const visibility = { chains: false }
    expect(toggleColumnVisibility(visibility, COLUMNS, 'host', false)).toBe(
      visibility,
    )
  })
})

describe('clampColumnWidth', () => {
  it('clamps to the column minWidth and rounds fractions', () => {
    const column: SkinConnectionColumn = {
      id: 'host',
      defaultVisible: true,
      minWidth: 140,
    }
    expect(clampColumnWidth(column, 40)).toBe(140)
    expect(clampColumnWidth(column, 199.6)).toBe(200)
  })

  it('falls back to 60 when the column is unknown', () => {
    expect(clampColumnWidth(undefined, 12)).toBe(60)
    expect(clampColumnWidth(undefined, 180)).toBe(180)
  })
})

describe('resolveColumnWidth', () => {
  const column = {
    id: 'host',
    defaultVisible: true,
    width: 180,
    minWidth: 140,
  } satisfies SkinConnectionColumn

  it('prefers the stored width, then width, minWidth and 120', () => {
    expect(resolveColumnWidth(column, 220)).toBe(220)
    expect(resolveColumnWidth(column, undefined)).toBe(180)
    expect(
      resolveColumnWidth(
        { id: 'host', defaultVisible: true, minWidth: 90 },
        undefined,
      ),
    ).toBe(90)
    expect(
      resolveColumnWidth({ id: 'host', defaultVisible: true }, undefined),
    ).toBe(120)
  })
})

describe('time column', () => {
  it('keeps the start-time id separate from duration', () => {
    const columns: SkinConnectionColumn[] = [
      { id: 'duration', defaultVisible: true },
      { id: 'time', defaultVisible: false },
    ]
    expect(
      reconcileColumnOrder(
        ['time', 'duration'],
        columns.map((column) => column.id),
      ),
    ).toEqual(['time', 'duration'])
    expect(toggleColumnVisibility({}, columns, 'time', true)).toEqual({
      time: true,
    })
  })
})

describe('resetColumnPreferences', () => {
  it('clears visibility, order and widths', () => {
    expect(resetColumnPreferences()).toEqual({
      visibility: {},
      order: [],
      widths: {},
    })
  })
})
