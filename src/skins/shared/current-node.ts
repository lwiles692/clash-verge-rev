import {
  findCurrentGroupMember,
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

  while (currentGroup) {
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
