import { useCallback, useMemo, useState } from 'react'

import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useGroupsDelays } from '@/hooks/use-group-delays'
import { PRESET_PROXY_NAMES } from '@/hooks/use-proxy-delay-state'
import { useProxySelection } from '@/hooks/use-proxy-selection'
import { useVerge } from '@/hooks/use-verge'
import { useAppRefreshers, useProxiesData } from '@/providers/app-data-context'
import delayManager from '@/services/delay'
import {
  createMemberResolver,
  isIdleChain,
  isInteractableMember,
  type InteractableProxyMember,
  type ProxyViewV1,
  type ResolvedProxyMember,
} from '@/types/proxy-view'

import { projectSkinProxyGroups, type SkinProxyGroup } from './proxy-groups'

const DEFAULT_TIMEOUT = 10000
const DEFAULT_LATENCY_URL = 'http://cp.cloudflare.com/generate_204'
const SELECTABLE_GROUP_TYPES = ['Selector', 'URLTest', 'Fallback']
const proxyTestKey = (groupName: string, memberIndex: number) =>
  `${groupName}\0${memberIndex}`

const findGroup = (view: ProxyViewV1, groupName: string) =>
  view.global?.name === groupName
    ? view.global
    : view.groups.find((group) => group.name === groupName)

const testableMember = (
  member: ResolvedProxyMember,
): InteractableProxyMember | undefined => {
  if (!isInteractableMember(member)) return undefined
  if (isIdleChain(member)) return undefined
  if (PRESET_PROXY_NAMES.includes(member.ref.name)) return undefined
  return member
}

const adjustCount = (
  setter: (
    updater: (
      previous: ReadonlyMap<string, number>,
    ) => ReadonlyMap<string, number>,
  ) => void,
  key: string,
  delta: 1 | -1,
) => {
  setter((previous) => {
    const next = new Map(previous)
    const count = (next.get(key) ?? 0) + delta
    if (count > 0) {
      next.set(key, count)
    } else {
      next.delete(key)
    }
    return next
  })
}

export const useSkinProxies = () => {
  const { proxyView } = useProxiesData()
  const { refreshProxy } = useAppRefreshers()
  const { currentMode, isPending, onChangeMode } = useClashModeController()
  const { verge } = useVerge()
  const timeout = verge?.default_latency_timeout || DEFAULT_TIMEOUT
  const defaultLatencyUrl =
    verge?.default_latency_test?.trim() || DEFAULT_LATENCY_URL
  const [nodeTests, setNodeTests] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  )
  const [groupTests, setGroupTests] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  )

  const { select } = useProxySelection({
    onError: () => {
      void refreshProxy().catch(console.error)
    },
  })

  const groups = useMemo<SkinProxyGroup[]>(
    () => projectSkinProxyGroups(proxyView, currentMode),
    [currentMode, proxyView],
  )

  const groupNames = useMemo(
    () => groups.map((entry) => entry.group.name),
    [groups],
  )
  const delaysByGroup = useGroupsDelays(groupNames)

  const testingNodes = useMemo(() => new Set(nodeTests.keys()), [nodeTests])
  const testingGroups = useMemo(() => new Set(groupTests.keys()), [groupTests])

  const isNodeTesting = useCallback(
    (groupName: string, memberIndex: number) =>
      nodeTests.has(proxyTestKey(groupName, memberIndex)),
    [nodeTests],
  )
  const isGroupTesting = useCallback(
    (groupName: string) => groupTests.has(groupName),
    [groupTests],
  )

  const applyTestUrl = useCallback(
    (groupName: string, testUrl?: string) => {
      const group = proxyView ? findGroup(proxyView, groupName) : undefined
      delayManager.setUrl(
        groupName,
        testUrl?.trim() || group?.testUrl?.trim() || defaultLatencyUrl,
      )
    },
    [defaultLatencyUrl, proxyView],
  )

  const selectNode = useCallback(
    (groupName: string, proxyName: string, fixed?: string) => {
      if (!proxyView) return
      const group = findGroup(proxyView, groupName)
      if (!group || !SELECTABLE_GROUP_TYPES.includes(group.type)) return
      const resolve = createMemberResolver(proxyView)
      for (const memberRef of group.members) {
        const member = resolve(memberRef)
        if (member.ref.name !== proxyName || !isInteractableMember(member)) {
          continue
        }
        select(group.name, member.ref.name, fixed ?? group.fixed)
        return
      }
    },
    [proxyView, select],
  )

  const testNodeDelay = useCallback(
    async (groupName: string, memberIndex: number, testUrl?: string) => {
      if (!proxyView) return
      const group = findGroup(proxyView, groupName)
      const memberRef = group?.members[memberIndex]
      if (!group || !memberRef) return
      const member = testableMember(createMemberResolver(proxyView)(memberRef))
      if (!member) return
      applyTestUrl(groupName, testUrl)
      const key = proxyTestKey(groupName, memberIndex)
      adjustCount(setNodeTests, key, 1)
      try {
        await delayManager.checkDelay(member, groupName, timeout)
      } catch (error) {
        console.error(
          `[skin] node delay test failed, node: ${member.ref.name}`,
          error,
        )
      } finally {
        adjustCount(setNodeTests, key, -1)
      }
    },
    [applyTestUrl, proxyView, timeout],
  )

  const testGroupDelay = useCallback(
    async (
      groupName: string,
      nodeNames: readonly string[] = [],
      testUrl?: string,
    ) => {
      if (!proxyView) return
      const group = findGroup(proxyView, groupName)
      if (!group) return
      const resolve = createMemberResolver(proxyView)
      const members = group.members
        .map((memberRef) => resolve(memberRef))
        .filter(isInteractableMember)
        .filter(
          (member) =>
            !isIdleChain(member) &&
            (nodeNames.length === 0 || nodeNames.includes(member.ref.name)),
        )
      if (members.length === 0) return
      applyTestUrl(groupName, testUrl)
      adjustCount(setGroupTests, groupName, 1)
      try {
        await delayManager.checkListDelay(members, groupName, timeout)
      } catch (error) {
        console.error(
          `[skin] group delay test failed, group: ${groupName}`,
          error,
        )
      } finally {
        adjustCount(setGroupTests, groupName, -1)
        await refreshProxy().catch(console.error)
      }
    },
    [applyTestUrl, proxyView, refreshProxy, timeout],
  )

  return {
    groups,
    currentMode,
    isPending,
    onChangeMode,
    selectNode,
    testNodeDelay,
    testGroupDelay,
    delaysByGroup,
    testingNodes,
    testingGroups,
    isNodeTesting,
    isGroupTesting,
    refreshProxy,
  }
}
