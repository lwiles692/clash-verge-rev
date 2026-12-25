import i18n from 'i18next'

import { builtinProxyPolicies } from '@/components/profile/rule-types'
import { getNetworkInterfaces, readProfileFile } from '@/services/cmds'
import parseUri from '@/utils/uri-parser'
import { parseYamlSafe } from '@/utils/yaml'

export type SequenceKind = 'rules' | 'groups' | 'proxies'
export type Entry = string | IProxyConfig | IProxyGroupConfig
export const nameOf = (entry: Entry) =>
  typeof entry === 'string' ? entry : entry?.name

function entries(input: unknown): Entry[] {
  return Array.isArray(input)
    ? input.filter((entry) => typeof nameOf(entry) === 'string')
    : []
}
export function normalizeSequence(config: ISeqProfileConfig | null) {
  return {
    ...config,
    prepend: entries(config?.prepend),
    append: entries(config?.append),
    delete: entries(config?.delete).map(nameOf),
  }
}

async function readMapping(
  uid?: string | null,
): Promise<Record<string, unknown>> {
  if (!uid) return {}
  const value = parseYamlSafe(await readProfileFile(uid))
  if (value === null) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(
      (i18n.language?.startsWith('zh')
        ? 'YAML 映射无效：'
        : 'Invalid YAML mapping: ') + uid,
    )
  return value as Record<string, unknown>
}

export async function loadSequenceData(item: IProfileItem, kind: SequenceKind) {
  const related =
    kind === 'rules'
      ? item.option?.groups
      : kind === 'groups'
        ? item.option?.proxies
        : null
  const [profile, merge, global, extra, interfaces] = await Promise.all([
    readMapping(item.uid),
    readMapping(kind === 'proxies' ? null : item.option?.merge),
    readMapping(kind === 'proxies' ? null : 'Merge'),
    readMapping(related),
    kind === 'groups' ? getNetworkInterfaces() : [],
  ])
  const sources = [profile, merge, global]
  const names = (key: string) =>
    sources.flatMap((source) => entries(source[key]).map(nameOf))
  const keys = (key: string) => [
    ...new Set(
      sources.flatMap((source) => {
        const value = source[key]
        return typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value)
          ? Object.keys(value)
          : []
      }),
    ),
  ]
  const deleted = new Set(entries(extra.delete).map(nameOf))
  const policies = [
    ...builtinProxyPolicies,
    ...entries(extra.prepend).map(nameOf),
    ...names(kind === 'rules' ? 'proxy-groups' : 'proxies').filter(
      (name) => !deleted.has(name),
    ),
    ...entries(extra.append).map(nameOf),
  ]
  return {
    original: entries(profile[kind === 'groups' ? 'proxy-groups' : kind]),
    policies: [...new Set(policies)],
    interfaces,
    providers: keys('proxy-providers'),
    ruleSets: keys('rule-providers'),
    subRules: keys('sub-rules'),
  }
}

export type SequenceData = Awaited<ReturnType<typeof loadSequenceData>>

export function parseProxyLines(input: string) {
  let text = input.trim()
  if (!text.includes('://')) {
    const bytes = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
    text = new TextDecoder().decode(
      Uint8Array.from(bytes, (c) => c.charCodeAt(0)),
    )
  }
  const proxies = new Map<string, IProxyConfig>()
  for (const line of text.split(/\r?\n/u)) {
    if (!line.trim()) continue
    const proxy = parseUri(line.trim())
    if (proxy.name) proxies.set(proxy.name, proxy)
  }
  return [...proxies.values()]
}
