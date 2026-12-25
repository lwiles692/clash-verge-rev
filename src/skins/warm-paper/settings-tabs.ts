export type WpSettingsTab =
  | 'general'
  | 'system'
  | 'appearance'
  | 'ports'
  | 'core'

export type WpSettingsPanel = 'basic' | 'clash' | 'advanced'

export interface WpSettingsReveal {
  tab: WpSettingsTab
  expand?: WpSettingsPanel
}

const SECTION_REVEAL: Record<string, WpSettingsReveal> = {
  'settings.sections.system.title': { tab: 'system' },
  'settings.sections.clash.title': { tab: 'ports', expand: 'clash' },
  'settings.components.verge.basic.title': { tab: 'general', expand: 'basic' },
  'settings.components.verge.advanced.title': {
    tab: 'core',
    expand: 'advanced',
  },
}

// Catalog sections do not map one-to-one onto the Warm Paper tabs.
const TARGET_REVEAL: Record<string, WpSettingsReveal> = {
  'settings.sections.system.fields.autoLaunch': { tab: 'general' },
  'settings.sections.system.fields.silentStart': { tab: 'general' },
  'settings.sections.system.toggles.systemProxy': { tab: 'system' },
  'settings.sections.system.toggles.tunMode': { tab: 'system' },
  'service-uninstall': { tab: 'system' },
  'settings.sections.clash.form.fields.allowLan': { tab: 'system' },
  'settings.sections.clash.form.fields.ipv6': { tab: 'core' },
  'settings.sections.clash.form.fields.logLevel': { tab: 'core' },
  'settings.components.verge.basic.fields.language': { tab: 'appearance' },
  'settings.components.verge.basic.fields.themeMode': { tab: 'appearance' },
  'settings.components.verge.basic.fields.skinCenter': { tab: 'appearance' },
}

export const resolveSectionReveal = (section: string): WpSettingsReveal =>
  SECTION_REVEAL[section] ?? { tab: 'general', expand: 'basic' }

export const resolveEntryReveal = (entry: {
  id: string
  section: string
  target?: string
  dialog?: string
}): WpSettingsReveal => {
  const reveal = entry.dialog
    ? undefined
    : TARGET_REVEAL[entry.target ?? entry.id]
  return reveal ?? resolveSectionReveal(entry.section)
}
