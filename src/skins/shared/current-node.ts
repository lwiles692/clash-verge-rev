import type { Rule } from 'tauri-plugin-mihomo-api'

import {
  findCurrentGroupMember,
  getRecord,
  type InteractableProxyMember,
  type ProxyGroupView,
  type ProxyViewV1,
} from '@/types/proxy-view'

const SELECTABLE_GROUP_TYPES = ['Selector', 'URLTest', 'Fallback']

export interface SkinCurrentNode {
  name: string
  groupName: string
  member: InteractableProxyMember
}

export const resolveSkinCurrentNode = (
  view: ProxyViewV1 | undefined,
  group: ProxyGroupView | undefined,
): SkinCurrentNode | null => {
  if (!view || !group) return null

  let currentGroup: ProxyGroupView | undefined = group
  let leaf: SkinCurrentNode | null = null

  const visited = new Set<string>()
  while (currentGroup) {
    if (visited.has(currentGroup.name)) return null
    visited.add(currentGroup.name)
    const current = findCurrentGroupMember(view, currentGroup)
    if (!current) return leaf
    leaf = {
      name: current.member.ref.name,
      groupName: currentGroup.name,
      member: current.member,
    }
    currentGroup =
      current.member.kind === 'group' &&
      SELECTABLE_GROUP_TYPES.includes(current.member.group.type)
        ? current.member.group
        : undefined
  }

  return leaf
}

export function resolveSkinEntryNode(
  view: ProxyViewV1 | undefined,
  mode: string | undefined,
  rules: readonly Pick<Rule, 'type' | 'proxy'>[],
): SkinCurrentNode | null {
  if (!view) return null
  if (mode === 'direct') {
    const node = view.direct && getRecord(view, view.direct)
    return node
      ? {
          name: 'DIRECT',
          groupName: 'DIRECT',
          member: {
            kind: 'node',
            node,
            ref: { kind: 'node', name: node.name, recordId: node.recordId },
          },
        }
      : null
  }
  if (mode === 'global')
    return resolveSkinCurrentNode(view, view.global ?? undefined)
  const counts = new Map<string, number>()
  for (const { proxy } of rules) counts.set(proxy, (counts.get(proxy) ?? 0) + 1)
  const match = rules.find((rule) => rule.type === 'Match')?.proxy
  let entry: ProxyGroupView | undefined
  let highest = -1
  for (const group of [...view.groups, view.global]) {
    if (!group || group.hidden || !SELECTABLE_GROUP_TYPES.includes(group.type))
      continue
    if (group.name === match) {
      entry = group
      break
    }
    const count = counts.get(group.name) ?? 0
    if (count > highest && (count || group !== view.global)) {
      entry = group
      highest = count
    }
  }
  return resolveSkinCurrentNode(view, entry)
}
