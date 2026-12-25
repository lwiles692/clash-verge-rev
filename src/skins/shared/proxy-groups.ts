import type { Rule } from 'tauri-plugin-mihomo-api'

import type { ClashMode } from '@/hooks/clash-mode'
import {
  createMemberResolver,
  isIdleChain,
  isInteractableMember,
  type InteractableProxyMember,
  PRESET_PROXY_NAMES,
  findCurrentGroupMember,
  type ProxyGroupView,
  type ProxyViewV1,
  type ResolvedProxyMember,
} from '@/types/proxy-view'

interface SkinProxyMember {
  index: number
  member: ResolvedProxyMember
}

export interface SkinProxyGroup {
  group: ProxyGroupView
  members: SkinProxyMember[]
}

const globalGroups = (view: ProxyViewV1): ProxyGroupView[] => {
  const { global } = view
  if (!global) return []
  const groups: ProxyGroupView[] = [global]
  const seen = new Set<string>([global.name])
  let current: InteractableProxyMember | undefined = findCurrentGroupMember(
    view,
    global,
  )?.member
  while (current?.kind === 'group' && !seen.has(current.group.name)) {
    groups.push(current.group)
    seen.add(current.group.name)
    current = findCurrentGroupMember(view, current.group)?.member
  }
  return groups
}

const ruleGroups = (
  view: ProxyViewV1,
  rules: readonly Pick<Rule, 'proxy'>[],
): ProxyGroupView[] => {
  const groups =
    view.groups.length > 0 || !view.global ? [...view.groups] : [view.global]
  const { global } = view
  if (
    global &&
    rules.some((rule) => rule.proxy === global.name) &&
    !groups.some((group) => group.name === global.name)
  ) {
    groups.push(global)
  }
  return groups
}

export const projectSkinProxyGroups = (
  view: ProxyViewV1 | undefined,
  mode: ClashMode | undefined,
  rules: readonly Pick<Rule, 'proxy'>[] = [],
): SkinProxyGroup[] => {
  if (!view || !mode || mode === 'direct') return []
  const rendered =
    mode === 'rule' ? ruleGroups(view, rules) : globalGroups(view)
  const resolve = createMemberResolver(view)
  return rendered
    .filter((group) => !group.hidden)
    .map((group) => ({
      group,
      members: group.members.map((member, index) => ({
        index,
        member: resolve(member),
      })),
    }))
}

export type SkinNode = Extract<ResolvedProxyMember, { kind: 'node' }>

export const selectableGroup = (type: string) =>
  ['Selector', 'URLTest', 'Fallback'].includes(type)

export const isTestableMember = (
  member: ResolvedProxyMember,
): member is InteractableProxyMember => {
  return (
    isInteractableMember(member) &&
    !isIdleChain(member) &&
    !PRESET_PROXY_NAMES.includes(member.ref.name)
  )
}

export function skinNodes(view: ProxyViewV1 | undefined) {
  const nodes = new Map<string, SkinNode>()
  if (!view) return []
  for (const node of Object.values(view.records)) {
    const { recordId, name } = node
    const member: SkinNode = {
      kind: 'node',
      node,
      ref: { kind: 'node', name, recordId },
    }
    if (isTestableMember(member)) nodes.set(recordId, member)
  }
  return [...nodes.values()]
}
