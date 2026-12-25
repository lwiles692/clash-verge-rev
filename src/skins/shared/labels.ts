import type { useTranslation } from 'react-i18next'

import type { TranslationKey } from '@/types/generated/i18n-keys'

type Translate = ReturnType<typeof useTranslation>['t']

const GROUP_TYPE_KEYS: Record<string, TranslationKey> = {
  Selector: 'skin.helpers.groupTypes.selector',
  URLTest: 'skin.helpers.groupTypes.urlTest',
  Fallback: 'skin.helpers.groupTypes.fallback',
  LoadBalance: 'skin.helpers.groupTypes.loadBalance',
  Relay: 'skin.helpers.groupTypes.relay',
}

const GROUP_TYPE_ALIASES: Record<string, string> = {
  select: 'Selector',
  'url-test': 'URLTest',
  fallback: 'Fallback',
  'load-balance': 'LoadBalance',
  relay: 'Relay',
}

export const groupTypeLabel = (type: string, t: Translate) => {
  const key = GROUP_TYPE_KEYS[GROUP_TYPE_ALIASES[type] ?? type]
  return key ? t(key) : t('skin.helpers.groupTypes.fallbackType')
}

export const logLevelLabel = (level: string, t: Translate) => {
  switch (level.toLowerCase()) {
    case 'info':
      return t('shared.filters.logLevels.info')
    case 'warning':
    case 'warn':
      return t('shared.filters.logLevels.warn')
    case 'error':
    case 'err':
    case 'exception':
      return t('shared.filters.logLevels.error')
    case 'debug':
      return t('shared.filters.logLevels.debug')
    case 'silent':
      return t('skin.helpers.logSilent')
    default:
      return level.toUpperCase()
  }
}

const STATUS_KEYS: Record<string, TranslationKey> = {
  Pending: 'tests.statuses.test.pending',
  Yes: 'tests.statuses.test.yes',
  'Originals Only': 'tests.statuses.test.originalsOnly',
  Soon: 'skin.helpers.unlock.soon',
  Risky: 'tests.statuses.test.risky',
  Completed: 'tests.statuses.test.completed',
  No: 'tests.statuses.test.no',
  Blocked: 'skin.helpers.unlock.blocked',
  'Disallowed ISP': 'tests.statuses.test.disallowedIsp',
  'Unsupported Country/Region': 'tests.statuses.test.unsupportedRegion',
  'No (IP Banned By Disney+)': 'tests.statuses.test.noDisney',
  'No (IP Banned By Netflix)': 'skin.helpers.unlock.netflixBanned',
  'No (Service Not Available)': 'skin.helpers.unlock.serviceUnavailable',
  'Failed (Network Connection)': 'tests.statuses.test.failedNetwork',
  'Failed (Invalid GraphQL Response)': 'skin.helpers.unlock.invalidGraphql',
  'Failed (Cannot extract assertion)':
    'skin.helpers.unlock.cannotExtractAssertion',
  'Failed (Cannot read token response)': 'skin.helpers.unlock.cannotReadToken',
  'Failed (Cannot Read Response)': 'skin.helpers.unlock.cannotReadResponse',
  'Failed (PAGE ERROR)': 'skin.helpers.unlock.pageError',
  'Failed (CDN API)': 'skin.helpers.unlock.cdnApi',
  Failed: 'tests.statuses.test.failed',
  Unknown: 'skin.helpers.unlock.unknown',
}

export function unlockStatusLabel(status: string, t: Translate) {
  const key = STATUS_KEYS[status]
  if (key) return t(key)
  if (status === 'Yes (但无法获取区域)')
    return t('skin.helpers.unlock.regionUnknown')
  if (status === 'Failed (解析错误)') return t('skin.helpers.unlock.parseError')
  const code = /^Failed \(状态码: (.+)\)$/.exec(status)
  if (code) return t('skin.helpers.unlock.statusCode', { code: code[1] })
  const request =
    /^Failed \((GraphQL|Cannot extract refresh token): (\d+).*\)$/.exec(status)
  if (request)
    return request[1] === 'GraphQL'
      ? t('skin.helpers.unlock.graphqlFailed', { code: request[2] })
      : t('skin.helpers.unlock.refreshTokenFailed', { code: request[2] })
  const region = /^Failed \(Unknown region status for (.+)\)$/.exec(status)
  if (region)
    return t('skin.helpers.unlock.regionStatusUnknown', {
      region: region[1],
    })
  return status
}

export function unlockName(name: string, t: Translate) {
  if (name === '哔哩哔哩大陆') return t('skin.helpers.unlock.bilibiliMainland')
  if (name === '哔哩哔哩港澳台') return t('skin.helpers.unlock.bilibiliHmt')
  return name
}

export function unlockRegion(region: string, t: Translate) {
  return region
    .replace(' (from main page)', t('skin.helpers.unlock.fromMainPage'))
    .replace('（即将上线）', t('skin.helpers.unlock.comingSoon'))
}
