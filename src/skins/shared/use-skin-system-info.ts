import { useLockFn } from 'ahooks'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useServiceInstaller } from '@/hooks/use-service-installer'
import { useSystemState } from '@/hooks/use-system-state'
import {
  readLastCheckTime,
  updateLastCheckTime,
  useUpdate,
} from '@/hooks/use-update'
import { useVerge } from '@/hooks/use-verge'
import { getSystemInfo } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import { useQuery } from '@/services/query-client'
import type { TranslationKey } from '@/types/generated/i18n-keys'
import { version as appVersion } from '@root/package.json'

const getOsInfo = async () => {
  const info = await getSystemInfo()
  const sysName = info.system_name
  let sysVersion = info.system_version

  if (sysName && sysVersion.toLowerCase().startsWith(sysName.toLowerCase())) {
    sysVersion = sysVersion.substring(sysName.length).trim()
  }

  return `${sysName} ${sysVersion}`
}

const resolveModeLabelKey = (
  runningMode: string,
  isAdminMode: boolean,
  isSidecarMode: boolean,
): TranslationKey => {
  if (runningMode === 'NotRunning') {
    return 'home.components.systemInfo.badges.notRunning'
  }
  if (isAdminMode) {
    return isSidecarMode
      ? 'home.components.systemInfo.badges.adminMode'
      : 'home.components.systemInfo.badges.adminServiceMode'
  }
  return isSidecarMode
    ? 'home.components.systemInfo.badges.sidecarMode'
    : 'home.components.systemInfo.badges.serviceMode'
}

export function useSkinSystemInfo() {
  const { verge, patchVerge } = useVerge()
  const {
    runningMode,
    isAdminMode,
    isSidecarMode,
    isServiceMode,
    mutateSystemState,
  } = useSystemState()
  const { installServiceAndRestartCore } = useServiceInstaller()
  const { checkUpdate: triggerCheckUpdate, lastCheckUpdate } = useUpdate(true)
  const [checkingUpdate, setCheckingUpdate] = useState(false)

  const { data: osInfo = '' } = useQuery({
    queryKey: ['getSystemInfo'],
    queryFn: getOsInfo,
  })

  const lastCheckUpdateText = useMemo(
    () => (lastCheckUpdate ? new Date(lastCheckUpdate).toLocaleString() : '-'),
    [lastCheckUpdate],
  )

  useEffect(() => {
    if (!verge?.auto_check_update) return
    if (readLastCheckTime() !== null) return

    updateLastCheckTime()
    const timeoutId = window.setTimeout(() => {
      triggerCheckUpdate().catch(console.error)
    }, 5000)
    return () => window.clearTimeout(timeoutId)
  }, [verge?.auto_check_update, triggerCheckUpdate])

  const toggleAutoLaunch = useCallback(async () => {
    if (!verge) return
    try {
      await patchVerge({ enable_auto_launch: !verge.enable_auto_launch })
    } catch (err) {
      showNotice.error(err)
    }
  }, [verge, patchVerge])

  const installService = useCallback(async () => {
    if (!isSidecarMode) return
    await installServiceAndRestartCore()
    await mutateSystemState()
  }, [isSidecarMode, installServiceAndRestartCore, mutateSystemState])

  const checkForUpdate = useLockFn(async (onUpdateAvailable?: () => void) => {
    setCheckingUpdate(true)
    try {
      const result = await triggerCheckUpdate()
      if (!result.data?.available) {
        showNotice.success(
          'settings.components.verge.advanced.notifications.latestVersion',
        )
        return
      }
      showNotice.info('shared.feedback.notifications.updateAvailable', 2000)
      onUpdateAvailable?.()
    } catch (err) {
      console.warn('update check failed:', err)
      showNotice.warning(err)
    } finally {
      setCheckingUpdate(false)
    }
  })

  const modeLabelKey = resolveModeLabelKey(
    runningMode,
    isAdminMode,
    isSidecarMode,
  )

  return {
    osInfo,
    autoLaunchEnabled: verge?.enable_auto_launch || false,
    toggleAutoLaunch,
    runningMode,
    isAdminMode,
    isSidecarMode,
    isServiceMode,
    modeLabelKey,
    installService,
    lastCheckUpdateText,
    checkingUpdate,
    checkForUpdate,
    appVersion,
  }
}
