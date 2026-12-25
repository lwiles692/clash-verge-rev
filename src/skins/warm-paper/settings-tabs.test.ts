import { describe, expect, it } from 'vitest'

import { resolveEntryReveal, resolveSectionReveal } from './settings-tabs'

describe('resolveSectionReveal', () => {
  it('maps each catalog section to the tab holding its targets', () => {
    expect(resolveSectionReveal('settings.sections.system.title')).toEqual({
      tab: 'system',
    })
    expect(resolveSectionReveal('settings.sections.clash.title')).toEqual({
      tab: 'ports',
      expand: 'clash',
    })
    expect(
      resolveSectionReveal('settings.components.verge.advanced.title'),
    ).toEqual({ tab: 'core', expand: 'advanced' })
    expect(
      resolveSectionReveal('settings.components.verge.basic.title'),
    ).toEqual({ tab: 'general', expand: 'basic' })
  })
})

describe('resolveEntryReveal', () => {
  it('prefers the tab holding the Warm Paper native row', () => {
    expect(
      resolveEntryReveal({
        id: 'settings.sections.clash.form.fields.allowLan',
        section: 'settings.sections.clash.title',
      }),
    ).toEqual({ tab: 'system' })
    expect(
      resolveEntryReveal({
        id: 'settings.sections.system.fields.autoLaunch',
        section: 'settings.sections.system.title',
      }),
    ).toEqual({ tab: 'general' })
    expect(
      resolveEntryReveal({
        id: 'settings.components.verge.basic.fields.themeMode',
        section: 'settings.components.verge.basic.title',
      }),
    ).toEqual({ tab: 'appearance' })
  })

  it('jumps to the service mode button for the uninstall entry', () => {
    expect(
      resolveEntryReveal({
        id: 'service-uninstall',
        section: 'settings.sections.clash.title',
      }),
    ).toEqual({ tab: 'system' })
    expect(
      resolveEntryReveal({
        id: 'service-uninstall',
        section: 'settings.sections.system.title',
      }),
    ).toEqual({ tab: 'system' })
  })

  it('uses the catalog target before the entry id', () => {
    expect(
      resolveEntryReveal({
        id: 'service-uninstall',
        section: 'settings.sections.system.title',
        target: 'settings.sections.clash.form.fields.ipv6',
      }),
    ).toEqual({ tab: 'core' })
  })

  it('falls back to the section for dialog entries', () => {
    expect(
      resolveEntryReveal({
        id: 'layout-viewer',
        section: 'settings.components.verge.basic.title',
        dialog: 'layout-viewer',
      }),
    ).toEqual({ tab: 'general', expand: 'basic' })
  })

  it('falls back to the embedded basic panel for unknown sections', () => {
    expect(resolveSectionReveal('unknown.section')).toEqual({
      tab: 'general',
      expand: 'basic',
    })
  })
})
