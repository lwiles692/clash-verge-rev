const groupLabels: Record<string, string> = {
  Selector: '手动选择',
  URLTest: '自动测速',
  Fallback: '故障转移',
  LoadBalance: '负载均衡',
  Relay: '链式代理',
}

const groupKeys: Record<string, string> = {
  select: 'Selector',
  'url-test': 'URLTest',
  fallback: 'Fallback',
  'load-balance': 'LoadBalance',
  relay: 'Relay',
}

export const groupTypeZh = (type: string) =>
  groupLabels[groupKeys[type] ?? type] ?? '策略组'

export const LOG_LEVEL_ZH: Record<string, string> = {
  info: '常规信息',
  warning: '警告',
  warn: '警告',
  error: '错误',
  err: '错误',
  debug: '调试',
  silent: '关闭日志',
  exception: '异常',
  log: '日志',
}

const STATUS_LABELS: Record<string, { zh: string; en: string }> = {
  Pending: { zh: '待检测', en: 'Pending' },
  Yes: { zh: '完整解锁', en: 'Unlocked' },
  'Originals Only': { zh: '仅自制剧', en: 'Originals only' },
  Soon: { zh: '即将上线', en: 'Coming soon' },
  Risky: { zh: '部分受限', en: 'Risky' },
  Completed: { zh: '已完成', en: 'Completed' },
  No: { zh: '不支持', en: 'Unsupported' },
  Blocked: { zh: '已封锁', en: 'Blocked' },
  'Disallowed ISP': { zh: '运营商受限', en: 'Disallowed ISP' },
  'Unsupported Country/Region': {
    zh: '不支持该地区',
    en: 'Unsupported region',
  },
}

const unlockFailuresZh: Record<string, string> = {
  Failed: '检测失败',
  Unknown: '未知',
  'No (IP Banned By Disney+)': 'IP 被 Disney+ 封禁',
  'No (IP Banned By Netflix)': 'IP 被 Netflix 封禁',
  'No (Service Not Available)': '服务不可用',
  'Failed (Network Connection)': '网络连接失败',
  'Failed (Invalid GraphQL Response)': 'GraphQL 响应无效',
  'Failed (Cannot extract assertion)': '无法获取身份断言',
  'Failed (Cannot read token response)': '无法读取令牌响应',
  'Failed (Cannot Read Response)': '无法读取响应',
  'Failed (PAGE ERROR)': '页面错误',
  'Failed (CDN API)': 'CDN 接口错误',
}

export function unlockStatusLabel(status: string, zh: boolean) {
  const known = STATUS_LABELS[status]
  if (known) return zh ? known.zh : known.en
  if (status === 'Yes (但无法获取区域)')
    return zh ? '支持，地区未知' : 'Supported, region unknown'
  if (status === 'Failed (解析错误)')
    return zh ? '解析失败' : 'Invalid response'
  const code = /^Failed \(状态码: (.+)\)$/.exec(status)
  if (code) return zh ? `状态码 ${code[1]}` : `Status code ${code[1]}`
  if (!zh) return status
  const request =
    /^Failed \((GraphQL|Cannot extract refresh token): (\d+).*\)$/.exec(status)
  if (request) {
    const reason =
      request[1] === 'GraphQL' ? 'GraphQL 请求失败' : '无法获取刷新令牌'
    return `${reason} ${request[2]}`
  }
  const region = /^Failed \(Unknown region status for (.+)\)$/.exec(status)
  if (region) return `地区状态未知 ${region[1]}`
  return unlockFailuresZh[status] ?? status
}

export function unlockName(name: string, zh: boolean) {
  if (zh) return name
  if (name === '哔哩哔哩大陆') return 'Bilibili Mainland China'
  if (name === '哔哩哔哩港澳台') return 'Bilibili HK, Macao and Taiwan'
  return name
}

export function unlockRegion(region: string, zh: boolean) {
  return zh
    ? region.replace(' (from main page)', '（来自主页）')
    : region.replace('（即将上线）', ' (coming soon)')
}
