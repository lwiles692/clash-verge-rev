import type { ClashMode } from '@/hooks/clash-mode'
import {
  createMemberResolver,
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
  const current = findCurrentGroupMember(view, global)?.member
  return current?.kind === 'group' ? [global, current.group] : [global]
}

export const projectSkinProxyGroups = (
  view: ProxyViewV1 | undefined,
  mode: ClashMode | undefined,
): SkinProxyGroup[] => {
  if (!view || !mode || mode === 'direct') return []
  const rendered =
    mode === 'rule'
      ? view.groups.length > 0 || !view.global
        ? view.groups
        : [view.global]
      : globalGroups(view)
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
