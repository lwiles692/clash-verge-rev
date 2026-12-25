import { useCallback, useMemo, useState } from 'react'

import { useClashModeController } from '@/hooks/use-clash-mode-controller'
import { useGroupsDelays } from '@/hooks/use-group-delays'
import { useProxySelection } from '@/hooks/use-proxy-selection'
import { useVerge } from '@/hooks/use-verge'
import {
  useAppRefreshers,
  useProxiesData,
  useRulesData,
} from '@/providers/app-data-context'
import delayManager from '@/services/delay'
import {
  createMemberResolver,
  isInteractableMember,
  type InteractableProxyMember,
  type ProxyViewV1,
  type ResolvedProxyMember,
} from '@/types/proxy-view'

import {
  isTestableMember,
  projectSkinProxyGroups,
  selectableGroup,
  type SkinProxyGroup,
} from './proxy-groups'
import { useSkinPageVisible } from './use-skin-active'

const DEFAULT_TIMEOUT = 10000
const DEFAULT_LATENCY_URL = 'http://cp.cloudflare.com/generate_204'
const proxyTestKey = (groupName: string, member: ResolvedProxyMember) =>
  `${groupName}\0${member.kind}\0${member.kind === 'node' ? member.node.recordId : member.ref.name}`

const findGroup = (view: ProxyViewV1, groupName: string) =>
  view.global?.name === groupName
    ? view.global
    : view.groups.find((group) => group.name === groupName)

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

export function useSkinGroupDelays(
  groups: SkinProxyGroup[],
  includeUngrouped = false,
) {
  const names = useMemo(() => {
    const names = groups.map(({ group }) => group.name)
    if (includeUngrouped) names.push('')
    return names
  }, [groups, includeUngrouped])
  return useGroupsDelays(names)
}

interface OptimisticSelection {
  proxyName: string
  baseView: ProxyViewV1 | undefined
}

export const useSkinProxies = () => {
  const pageVisible = useSkinPageVisible()
  const { proxyView } = useProxiesData(pageVisible)
  const { rules } = useRulesData()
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
  const [optimisticSelections, setOptimisticSelections] = useState<
    ReadonlyMap<string, OptimisticSelection>
  >(() => new Map())

  const { select } = useProxySelection({
    onError: () => {
      setOptimisticSelections(new Map())
      void refreshProxy().catch(console.error)
    },
  })

  const effectiveProxyView = useMemo(() => {
    if (!proxyView || optimisticSelections.size === 0) return proxyView
    let globalChanged = false
    let groupsChanged = false
    const globalOpt = proxyView.global
      ? optimisticSelections.get(proxyView.global.name)
      : undefined
    const nextGlobal =
      proxyView.global &&
      globalOpt &&
      globalOpt.baseView === proxyView &&
      proxyView.global.now !== globalOpt.proxyName
        ? ((globalChanged = true),
          { ...proxyView.global, now: globalOpt.proxyName })
        : proxyView.global

    const nextGroups = proxyView.groups.map((group) => {
      const opt = optimisticSelections.get(group.name)
      if (!opt || opt.baseView !== proxyView || group.now === opt.proxyName) {
        return group
      }
      groupsChanged = true
      return { ...group, now: opt.proxyName }
    })

    if (!globalChanged && !groupsChanged) return proxyView
    return {
      ...proxyView,
      global: nextGlobal,
      groups: nextGroups,
    }
  }, [optimisticSelections, proxyView])

  const groups = useMemo<SkinProxyGroup[]>(
    () => projectSkinProxyGroups(effectiveProxyView, currentMode, rules),
    [currentMode, effectiveProxyView, rules],
  )

  const isNodeTesting = useCallback(
    (groupName: string, member: ResolvedProxyMember) =>
      nodeTests.has(proxyTestKey(groupName, member)),
    [nodeTests],
  )
  const isGroupTesting = useCallback(
    (groupName: string) => groupTests.has(groupName),
    [groupTests],
  )

  const applyTestUrl = useCallback(
    (groupName: string) => {
      const group = proxyView ? findGroup(proxyView, groupName) : undefined
      delayManager.setUrl(
        groupName,
        group?.testUrl?.trim() || defaultLatencyUrl,
      )
    },
    [defaultLatencyUrl, proxyView],
  )

  const selectNode = useCallback(
    (groupName: string, proxyName: string, fixed?: string) => {
      if (!proxyView) return
      const group = findGroup(proxyView, groupName)
      if (!group || !selectableGroup(group.type)) return
      const resolve = createMemberResolver(proxyView)
      for (const memberRef of group.members) {
        const member = resolve(memberRef)
        if (member.ref.name !== proxyName || !isInteractableMember(member)) {
          continue
        }
        setOptimisticSelections((prev) => {
          const next = new Map(prev)
          next.set(group.name, {
            proxyName: member.ref.name,
            baseView: proxyView,
          })
          return next
        })
        select(group.name, member.ref.name, fixed ?? group.fixed)
        return
      }
    },
    [proxyView, select],
  )

  const testNodeDelay = useCallback(
    async (groupName: string, member: ResolvedProxyMember) => {
      if (!isTestableMember(member)) return
      applyTestUrl(groupName)
      const key = proxyTestKey(groupName, member)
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
    [applyTestUrl, timeout],
  )

  const testMembers = useCallback(
    async (groupName: string, members: InteractableProxyMember[]) => {
      applyTestUrl(groupName)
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
      }
    },
    [applyTestUrl, timeout],
  )

  const testGroupDelay = useCallback(
    async (groupName: string) => {
      if (!proxyView) return
      const group = findGroup(proxyView, groupName)
      if (!group) return
      const resolve = createMemberResolver(proxyView)
      const members = group.members
        .map((memberRef) => resolve(memberRef))
        .filter(isTestableMember)
      if (!members.length) return
      await testMembers(groupName, members)
      await refreshProxy().catch(console.error)
    },
    [testMembers, proxyView, refreshProxy],
  )

  return {
    groups,
    proxyView: effectiveProxyView,
    timeout,
    testMembers,
    currentMode,
    isPending,
    onChangeMode,
    selectNode,
    testNodeDelay,
    testGroupDelay,
    testing: nodeTests.size > 0 || groupTests.size > 0,
    isNodeTesting,
    isGroupTesting,
    refreshProxy,
  }
}
