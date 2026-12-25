import { describe, expect, it } from 'vitest'

import type {
  ProxyGroupView_Serialize,
  ProxyMemberRef,
  ProxyNodeView_Serialize,
  ProxyViewV1_Serialize,
} from '@/services/bindings'

import { projectSkinProxyGroups, skinNodes } from './proxy-groups'

const capabilities = {
  udp: false,
  xudp: false,
  tfo: false,
  mptcp: false,
  smux: false,
}

const node: ProxyNodeView_Serialize = {
  recordId: 'n1',
  name: 'Node A',
  type: 'Shadowsocks',
  history: [],
  source: { kind: 'core', proxyName: 'Node A' },
  ...capabilities,
}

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

const view = (
  groups: ProxyGroupView_Serialize[],
  global: ProxyGroupView_Serialize | null = null,
): ProxyViewV1_Serialize => ({
  schemaVersion: 1,
  orderSource: 'runtime',
  providerState: 'ready',
  global,
  direct: null,
  groups,
  records: { n1: node },
  standalone: [],
  providers: [],
})

const nodeMember: ProxyMemberRef = {
  kind: 'node',
  name: 'Node A',
  recordId: 'n1',
}

describe('projectSkinProxyGroups', () => {
  it('projects rule-mode groups with resolved members and skips hidden ones', () => {
    const proxy = view(
      [
        group('Proxy', [nodeMember]),
        group('Hidden', [nodeMember], { hidden: true }),
      ],
      group('GLOBAL', [nodeMember]),
    )

    const projected = projectSkinProxyGroups(proxy, 'rule')

    expect(projected.map((entry) => entry.group.name)).toEqual(['Proxy'])
    expect(projected[0].members).toHaveLength(1)
    expect(projected[0].members[0].index).toBe(0)
    expect(projected[0].members[0].member.kind).toBe('node')
  })

  it('falls back to GLOBAL in rule mode when no groups are defined', () => {
    const proxy = view([], group('GLOBAL', [nodeMember]))

    const projected = projectSkinProxyGroups(proxy, 'rule')

    expect(projected.map((entry) => entry.group.name)).toEqual(['GLOBAL'])
  })

  it('projects GLOBAL plus the current sub-group in global mode', () => {
    const subGroup = group('Proxy', [nodeMember])
    const global = group('GLOBAL', [{ kind: 'group', name: 'Proxy' }], {
      now: 'Proxy',
    })
    const proxy = view([subGroup], global)

    const projected = projectSkinProxyGroups(proxy, 'global')

    expect(projected.map((entry) => entry.group.name)).toEqual([
      'GLOBAL',
      'Proxy',
    ])
  })

  it('walks nested sub-groups behind GLOBAL in global mode', () => {
    const leaf = group('HK', [nodeMember], { now: 'Node A' })
    const auto = group('Auto', [{ kind: 'group', name: 'HK' }], {
      now: 'HK',
    })
    const global = group('GLOBAL', [{ kind: 'group', name: 'Auto' }], {
      now: 'Auto',
    })
    const proxy = view([auto, leaf], global)

    expect(
      projectSkinProxyGroups(proxy, 'global').map((entry) => entry.group.name),
    ).toEqual(['GLOBAL', 'Auto', 'HK'])
  })

  it('stops walking when a nested group chain loops back', () => {
    const first = group('A', [{ kind: 'group', name: 'B' }], { now: 'B' })
    const second = group('B', [{ kind: 'group', name: 'A' }], { now: 'A' })
    const global = group('GLOBAL', [{ kind: 'group', name: 'A' }], {
      now: 'A',
    })
    const proxy = view([first, second], global)

    expect(
      projectSkinProxyGroups(proxy, 'global').map((entry) => entry.group.name),
    ).toEqual(['GLOBAL', 'A', 'B'])
  })

  it('adds GLOBAL in rule mode when a rule points at it', () => {
    const proxy = view(
      [group('Proxy', [nodeMember])],
      group('GLOBAL', [nodeMember]),
    )

    const projected = projectSkinProxyGroups(proxy, 'rule', [
      { proxy: 'Proxy' },
      { proxy: 'GLOBAL' },
    ])

    expect(projected.map((entry) => entry.group.name)).toEqual([
      'Proxy',
      'GLOBAL',
    ])
  })

  it('leaves GLOBAL out in rule mode when no rule points at it', () => {
    const proxy = view(
      [group('Proxy', [nodeMember])],
      group('GLOBAL', [nodeMember]),
    )

    expect(
      projectSkinProxyGroups(proxy, 'rule', [{ proxy: 'Proxy' }]).map(
        (entry) => entry.group.name,
      ),
    ).toEqual(['Proxy'])
  })

  it('projects only GLOBAL when its selection is a node', () => {
    const global = group('GLOBAL', [nodeMember], { now: 'Node A' })
    const proxy = view([group('Proxy', [nodeMember])], global)

    expect(
      projectSkinProxyGroups(proxy, 'global').map((entry) => entry.group.name),
    ).toEqual(['GLOBAL'])
  })

  it('projects nothing for direct mode, unknown modes or missing data', () => {
    const proxy = view(
      [group('Proxy', [nodeMember])],
      group('GLOBAL', [nodeMember]),
    )

    expect(projectSkinProxyGroups(proxy, 'direct')).toEqual([])
    expect(projectSkinProxyGroups(proxy, undefined)).toEqual([])
    expect(projectSkinProxyGroups(undefined, 'rule')).toEqual([])
  })
})

it('counts each real record once, including nodes outside visible groups', () => {
  const data = view([group('A', [nodeMember]), group('B', [nodeMember])])
  for (const name of [
    'DIRECT',
    'REJECT',
    'REJECT-DROP',
    'PASS',
    'COMPATIBLE',
  ]) {
    data.records[name] = { ...node, name, recordId: name }
  }
  data.records.idle = { ...node, name: 'Idle', recordId: 'idle', type: 'Chain' }
  data.records.n2 = {
    ...node,
    recordId: 'n2',
    source: { kind: 'provider', providerName: 'second', proxyName: 'Node A' },
  }
  expect(skinNodes(data).map((member) => member.node.recordId)).toEqual([
    'n1',
    'n2',
  ])
})
