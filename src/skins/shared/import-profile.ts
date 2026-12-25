import { importProfile } from '@/services/cmds'
import { errorDetail } from '@/services/notice-service'

export const importProfileWithRetry = async (
  url: string,
  onRetry?: () => void,
) => {
  try {
    await importProfile(url)
    return 'direct' as const
  } catch (initialErr) {
    if (errorDetail(initialErr).toLowerCase().includes('legacy tls')) {
      throw initialErr
    }
    onRetry?.()
    await importProfile(url, {
      with_proxy: false,
      self_proxy: true,
    })
    return 'proxy' as const
  }
}
