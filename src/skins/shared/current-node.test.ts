import { describe, expect, it } from 'vitest'

import type {
  ProxyGroupView_Serialize,
  ProxyMemberRef,
  ProxyNodeView_Serialize,
  ProxyViewV1_Serialize,
} from '@/services/bindings'

import { resolveSkinCurrentNode } from './current-node'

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
