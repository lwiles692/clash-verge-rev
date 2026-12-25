import { describe, expect, it } from 'vitest'

import type {
  ProxyGroupView_Serialize,
  ProxyMemberRef,
  ProxyNodeView_Serialize,
  ProxyViewV1_Serialize,
} from '@/services/bindings'

import { resolveSkinCurrentNode, resolveSkinEntryNode } from './current-node'

const capabilities = {
  udp: false,
  xudp: false,
  tfo: false,
  mptcp: false,
  smux: false,
}

const node = (recordId: string, name: string): ProxyNodeView_Serialize => ({
  recordId,
  name,
  type: 'Shadowsocks',
  history: [],
  source: { kind: 'core', proxyName: name },
  ...capabilities,
})

const group = (
  name: string,
  members: ProxyMemberRef[],
  overrides: Partial<ProxyGroupView_Serialize> = {},
): ProxyGroupView_Serialize => ({
  name,
  type: 'Selector',
  history: [],
  members,
  ...capabilities,
  ...overrides,
})

describe('resolveSkinCurrentNode', () => {
  it('follows a nested group selection to the leaf node', () => {
    const leaf = node('n1', 'Node A')
    const region = group(
      'JP',
      [{ kind: 'node', name: 'Node A', recordId: 'n1' }],
      { now: 'Node A' },
    )
    const proxy = group('Proxies', [{ kind: 'group', name: 'JP' }], {
      now: 'JP',
    })
    const view: ProxyViewV1_Serialize = {
      schemaVersion: 1,
      orderSource: 'runtime',
      providerState: 'ready',
      global: null,
      direct: null,
      groups: [proxy, region],
      records: { n1: leaf },
      standalone: [],
      providers: [],
    }

    expect(resolveSkinCurrentNode(view, proxy)).toEqual({
      name: 'Node A',
      groupName: 'JP',
      member: {
        kind: 'node',
        ref: { kind: 'node', name: 'Node A', recordId: 'n1' },
        node: leaf,
      },
    })
  })

  it('returns null when the group has no current selection', () => {
    const proxy = group('Proxies', [{ kind: 'group', name: 'JP' }])
    const view: ProxyViewV1_Serialize = {
      schemaVersion: 1,
      orderSource: 'runtime',
      providerState: 'ready',
      global: null,
      direct: null,
      groups: [proxy],
      records: {},
      standalone: [],
      providers: [],
    }

    expect(resolveSkinCurrentNode(view, proxy)).toBeNull()
    expect(resolveSkinCurrentNode(undefined, proxy)).toBeNull()
  })
})

describe('resolveSkinEntryNode', () => {
  const child = (name: string, now: string) =>
    group(name, [{ kind: 'group', name: now }], { now })
  const leaf = (name: string) =>
    group(name, [{ kind: 'node', name: 'A', recordId: 'a' }], { now: 'A' })
  const view: ProxyViewV1_Serialize = {
    schemaVersion: 1,
    orderSource: 'runtime',
    providerState: 'ready',
    global: child('GLOBAL', 'Outer'),
    direct: 'd',
    groups: [
      leaf('First'),
      child('Outer', 'Inner'),
      { ...leaf('Inner'), hidden: true },
      { ...leaf('Hidden'), hidden: true },
    ],
    records: { a: node('a', 'A'), d: node('d', 'DIRECT') },
    standalone: [],
    providers: [],
  }
  it('follows GLOBAL through hidden subgroups', () => {
    expect(resolveSkinEntryNode(view, 'global', [])).toMatchObject({
      name: 'A',
      groupName: 'Inner',
    })
  })
  it('stops on cyclic groups', () => {
    expect(
      resolveSkinEntryNode(
        { ...view, groups: [child('Outer', 'GLOBAL')] },
        'global',
        [],
      ),
    ).toBeNull()
  })
  it('resolves the direct record', () => {
    expect(resolveSkinEntryNode(view, 'direct', [])).toMatchObject({
      name: 'DIRECT',
      member: { node: view.records.d },
    })
  })
  it('prefers Match over rule counts and ignores hidden entries', () => {
    const rules = [
      { type: 'Domain' as const, proxy: 'Outer' },
      { type: 'IPCIDR' as const, proxy: 'Outer' },
    ]
    expect(
      resolveSkinEntryNode(view, 'rule', [
        ...rules,
        { type: 'Match', proxy: 'First' },
      ])?.groupName,
    ).toBe('First')
    expect(
      resolveSkinEntryNode(view, 'rule', [
        ...rules,
        { type: 'Match', proxy: 'Hidden' },
      ])?.groupName,
    ).toBe('Inner')
    expect(resolveSkinEntryNode(view, 'rule', [])?.groupName).toBe('First')
  })
})
