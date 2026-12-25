import { alpha } from '@mui/material'
import { describe, expect, it } from 'vitest'

import { defaultTheme } from '@/pages/_theme'
import type { SkinPackage, SkinUiPreset } from '@/services/skin'

import {
  CLASSIC_FALLBACK_SKIN,
  createDuplicateSkinDraft,
  isValidCssColor,
  isValidSkinId,
  resolveActiveSkin,
  resolveScopedCss,
  resolveSkinTheme,
  resolveSkinUiPreset,
  TOP_LEVEL_AT_RULES,
  wrapCssInjectionWithScope,
} from './theme-resolver'

const cloneClassic = (): SkinPackage => ({
  ...CLASSIC_FALLBACK_SKIN,
  light: { ...CLASSIC_FALLBACK_SKIN.light },
  dark: { ...CLASSIC_FALLBACK_SKIN.dark },
  layout: { ...CLASSIC_FALLBACK_SKIN.layout },
})

describe('resolveSkinTheme', () => {
  it('applies classic fallback, skin tokens, then non-empty legacy overrides', () => {
    const skin = cloneClassic()
    skin.id = 'warm-test'
    skin.light.primary_color = '#111111'
    skin.light.secondary_color = '#333333'
    skin.light.background_color = '#F6F4EF'
    skin.light.surface_color = '#FFFFFF'
    skin.light.divider_color = 'rgba(1, 2, 3, 0.1)'
    skin.light.sidebar_color = '#EFECE4'
    skin.light.window_border_color = 'rgba(24, 28, 35, 0.13)'
    skin.layout = {
      card_radius: 16,
      font_family: 'Skin Sans',
      sidebar_width: 208,
    }
    skin.custom_css = '.skin { color: red; }'

    const resolved = resolveSkinTheme(skin, 'light', {
      primary_color: '#222222',
      secondary_color: '',
      font_family: 'User Sans',
      css_injection: '.user { color: blue; }',
    })

    expect(resolved.skinId).toBe('warm-test')
    expect(resolved.palette.primary_color).toBe('#222222')
    expect(resolved.palette.secondary_color).toBe('#333333')
    expect(resolved.palette.background_color).toBe('#F6F4EF')
    expect(resolved.palette.surface_color).toBe('#FFFFFF')
    expect(resolved.muiBackgroundDefault).toBe('#F6F4EF')
    expect(resolved.muiBackgroundPaper).toBe('#FFFFFF')
    expect(resolved.dialogBackground).toBe('#FFFFFF')
    expect(resolved.cardRadius).toBe(16)
    expect(resolved.sidebarWidth).toBe(208)
    expect(resolved.fontFamily).toBe('User Sans, Skin Sans')
    expect(resolved.cssVariables['--cv-bg']).toBe('#F6F4EF')
    expect(resolved.cssVariables['--cv-page-bg']).toBe('#F6F4EF')
    expect(resolved.cssVariables['--cv-page-container-bg']).toBe('#F6F4EF')
    expect(resolved.cssVariables['--cv-surface']).toBe('#FFFFFF')
    expect(resolved.cssVariables['--cv-sidebar-bg']).toBe('#EFECE4')
    expect(resolved.cssVariables['--cv-divider']).toBe('rgba(1, 2, 3, 0.1)')
    expect(resolved.cssVariables['--cv-border-strong']).toBe(
      'rgba(24, 28, 35, 0.13)',
    )
    expect(resolved.cssVariables['--cv-card-border']).toBe(
      '1px solid rgba(1, 2, 3, 0.1)',
    )
    expect(resolved.cssVariables['--cv-card-radius']).toBe('16px')
    expect(resolved.cssVariables['--cv-sidebar-width']).toBe('208px')
    expect(resolved.cssVariables['--background-color']).toBe('#F6F4EF')
    expect(resolved.cssVariables['--divider-color']).toBe('rgba(1, 2, 3, 0.1)')
    expect(resolved.cssVariables['--selection-color']).toBe(
      skin.light.selection_color,
    )
    expect(resolved.cssVariables['--scroller-color']).toBe(
      skin.light.scroller_color,
    )
    expect(resolved.cssVariables['--primary-main']).toBe('#222222')
    expect(resolved.cssVariables['--background-color-alpha']).toBe(
      'rgba(34, 34, 34, 0.1)',
    )
    expect(resolved.cssVariables['--window-border-color']).toBe(
      'rgba(24, 28, 35, 0.13)',
    )
    expect(resolved.cssVariables['--scrollbar-bg']).toBe('#F6F4EF')
    expect(resolved.cssVariables['--scrollbar-thumb']).toBe(
      skin.light.scroller_color,
    )
    expect(resolved.skinCss).toBe('.skin { color: red; }')
    expect(resolved.userCss).toBe('.user { color: blue; }')
  })

  it('falls back to classic tokens for invalid colors and default fonts', () => {
    const skin = cloneClassic()
    skin.light.primary_color = ''
    skin.light.background_color = 'not-a-color'
    skin.layout.font_family = null
    skin.layout.sidebar_width = null

    const resolved = resolveSkinTheme(skin, 'light')

    expect(resolved.palette.primary_color).toBe(
      CLASSIC_FALLBACK_SKIN.light.primary_color,
    )
    expect(resolved.palette.background_color).toBe(
      CLASSIC_FALLBACK_SKIN.light.background_color,
    )
    expect(resolved.fontFamily).toBe(defaultTheme.font_family)
    expect(resolved.sidebarWidth).toBe(200)
    expect(resolved.cssVariables['--cv-sidebar-width']).toBe('200px')
  })

  it('keeps classic light and dark values identical to the legacy appearance', () => {
    const light = resolveSkinTheme(CLASSIC_FALLBACK_SKIN, 'light')
    const dark = resolveSkinTheme(CLASSIC_FALLBACK_SKIN, 'dark')

    expect(CLASSIC_FALLBACK_SKIN.light.background_color).toBe('#F5F5F5')
    expect(light.palette.background_color).toBe('#F5F5F5')
    expect(light.palette.surface_color).toBe('#FFFFFF')
    expect(light.palette.primary_color).toBe('#007AFF')
    expect(light.muiBackgroundDefault).toBe('#F5F5F5')
    expect(light.muiBackgroundPaper).toBe('#F5F5F5')
    expect(light.dialogBackground).toBe('#FFFFFF')
    expect(light.cssVariables['--background-color']).toBe('#ECECEC')
    expect(light.cssVariables['--cv-page-bg']).toBe('#ECECEC')
    expect(light.cssVariables['--cv-page-container-bg']).toBe('#FFFFFF')
    expect(light.cssVariables['--cv-bg']).toBe('#ECECEC')
    expect(light.cssVariables['--cv-surface']).toBe('#FFFFFF')
    expect(light.cssVariables['--cv-card-border']).toBe('none')
    expect(light.cssVariables['--scrollbar-bg']).toBe('#F1F1F1')
    expect(light.cssVariables['--scrollbar-thumb']).toBe('#C1C1C1')
    expect(light.cssVariables['--background-color-alpha']).toBe(
      'rgba(0, 122, 255, 0.1)',
    )

    expect(dark.palette.background_color).toBe('#2E303D')
    expect(dark.palette.surface_color).toBe('#282A36')
    expect(dark.palette.primary_color).toBe('#0A84FF')
    expect(dark.muiBackgroundDefault).toBe('#2E303D')
    expect(dark.muiBackgroundPaper).toBe('#2E303D')
    expect(dark.dialogBackground).toBe('#2E303D')
    expect(dark.cssVariables['--background-color']).toBe('#2E303D')
    expect(dark.cssVariables['--cv-page-bg']).toBe('#1e1f27')
    expect(dark.cssVariables['--cv-page-container-bg']).toBe('#1e1f27')
    expect(dark.cssVariables['--cv-bg']).toBe('#1e1f27')
    expect(dark.cssVariables['--cv-surface']).toBe('#282A36')
    expect(dark.cssVariables['--cv-card-border']).toBe('none')
    expect(dark.cssVariables['--scrollbar-bg']).toBe('#2E303D')
    expect(dark.cssVariables['--scrollbar-thumb']).toBe('#555555')
  })

  it('exposes page, surface and card border tokens for non-classic skins', () => {
    const skin = cloneClassic()
    skin.id = 'cool-slate'
    skin.dark.background_color = '#13151A'
    skin.dark.surface_color = '#1E2129'
    skin.dark.divider_color = 'rgba(255, 255, 255, 0.08)'
    skin.dark.scroller_color = 'rgba(255, 255, 255, 0.18)'

    const resolved = resolveSkinTheme(skin, 'dark')

    expect(resolved.muiBackgroundDefault).toBe('#13151A')
    expect(resolved.muiBackgroundPaper).toBe('#1E2129')
    expect(resolved.dialogBackground).toBe('#1E2129')
    expect(resolved.cssVariables['--background-color']).toBe('#13151A')
    expect(resolved.cssVariables['--cv-page-bg']).toBe('#13151A')
    expect(resolved.cssVariables['--cv-page-container-bg']).toBe('#13151A')
    expect(resolved.cssVariables['--cv-surface']).toBe('#1E2129')
    expect(resolved.cssVariables['--cv-card-border']).toBe(
      '1px solid rgba(255, 255, 255, 0.08)',
    )
    expect(resolved.cssVariables['--scrollbar-bg']).toBe('#13151A')
    expect(resolved.cssVariables['--scrollbar-thumb']).toBe(
      'rgba(255, 255, 255, 0.18)',
    )
  })

  it('normalizes colors before MUI alpha and falls back for invalid values', () => {
    const skin = cloneClassic()
    skin.id = 'alpha-skin'
    skin.light.primary_color = 'RGB(10, 20, 30)'
    skin.light.secondary_color = '  rgba(24, 28, 35, 0.07)  '
    skin.light.info_color = 'HSL(210, 50%, 40%)'
    skin.light.background_color = '#3C3C4399'
    skin.light.surface_color = 'not-a-color'
    skin.light.warning_color = 'rgb(50%, 50%, 50%)'

    const resolved = resolveSkinTheme(skin, 'light')

    expect(resolved.palette.primary_color).toBe('rgb(10, 20, 30)')
    expect(resolved.palette.secondary_color).toBe('rgba(24, 28, 35, 0.07)')
    expect(resolved.palette.info_color).toBe('hsl(210, 50%, 40%)')
    expect(resolved.palette.background_color).toBe('#3C3C4399')
    expect(resolved.palette.surface_color).toBe(
      CLASSIC_FALLBACK_SKIN.light.surface_color,
    )
    expect(resolved.palette.warning_color).toBe(
      CLASSIC_FALLBACK_SKIN.light.warning_color,
    )

    const colors = [
      resolved.palette.primary_color,
      resolved.palette.secondary_color,
      resolved.palette.info_color,
      resolved.palette.background_color,
      resolved.palette.surface_color,
      resolved.palette.warning_color,
      resolved.muiBackgroundDefault,
      resolved.muiBackgroundPaper,
      resolved.dialogBackground,
      resolved.cssVariables['--primary-main'],
      resolved.cssVariables['--background-color'],
      resolved.cssVariables['--background-color-alpha'],
      resolved.cssVariables['--divider-color'],
      resolved.cssVariables['--selection-color'],
      resolved.cssVariables['--scroller-color'],
      resolved.cssVariables['--window-border-color'],
      resolved.cssVariables['--scrollbar-bg'],
      resolved.cssVariables['--scrollbar-thumb'],
      resolved.cssVariables['--cv-page-bg'],
      resolved.cssVariables['--cv-page-container-bg'],
      resolved.cssVariables['--cv-surface'],
      resolved.cssVariables['--cv-sidebar-bg'],
    ]
    for (const color of colors) {
      expect(() => alpha(color, 0.5), color).not.toThrow()
    }
  })

  it('scopes skin and legacy css independently and keeps legacy imports first', () => {
    const skinWithKeyframes = cloneClassic()
    skinWithKeyframes.id = 'scope-skin'
    skinWithKeyframes.custom_css =
      '@keyframes pulse { from { opacity: 0; } to { opacity: 1; } }'

    const skinFirst = resolveSkinTheme(
      skinWithKeyframes,
      'light',
      { css_injection: '.user { color: blue; }' },
      true,
    )
    expect(skinFirst.skinCss.startsWith('@keyframes pulse')).toBe(true)
    expect(skinFirst.skinCss).not.toContain('@scope')
    expect(skinFirst.userCss.startsWith('@scope ')).toBe(true)
    expect(skinFirst.userCss).toContain('.user { color: blue; }')
    expect(skinFirst.userCss).not.toContain('@keyframes')

    const skinWithSelectors = cloneClassic()
    skinWithSelectors.id = 'scope-skin'
    skinWithSelectors.custom_css = '.skin { color: red; }'
    const legacyTopLevel = [
      '@font-face {',
      '  font-family: TestFont;',
      '  src: url("test.woff2");',
      '}',
    ].join('\n')

    const legacyLast = resolveSkinTheme(
      skinWithSelectors,
      'light',
      { css_injection: legacyTopLevel },
      true,
    )
    expect(legacyLast.skinCss.startsWith('@scope ')).toBe(true)
    expect(legacyLast.skinCss).toContain('.skin { color: red; }')
    expect(legacyLast.userCss).toBe(legacyTopLevel)
    expect(legacyLast.userCss).not.toContain('@scope')

    const legacyImport = [
      '@import url("legacy.css");',
      '.user { color: blue; }',
    ].join('\n')
    const withImport = resolveSkinTheme(
      skinWithSelectors,
      'light',
      { css_injection: legacyImport },
      true,
    )
    expect(withImport.skinCss.startsWith('@scope ')).toBe(true)
    expect(withImport.userCss.startsWith('@import url("legacy.css");')).toBe(
      true,
    )
    expect(withImport.userCss).toBe(legacyImport)
    expect(withImport.userCss).not.toContain('@scope')
  })
})

describe('resolveSkinUiPreset', () => {
  it('prefers the declared preset over the skin id', () => {
    const skin = cloneClassic()
    skin.id = 'my-paper'
    skin.layout.preset = 'warm-paper'
    expect(resolveSkinUiPreset(skin)).toBe('warm-paper')

    skin.layout.preset = 'cool-slate'
    expect(resolveSkinUiPreset(skin)).toBe('cool-slate')

    skin.layout.preset = 'classic'
    expect(resolveSkinUiPreset(skin)).toBe('classic')
  })

  it('infers the preset from the skin id when the preset is missing', () => {
    const skin = cloneClassic()
    skin.layout.preset = null

    skin.id = 'warm-paper'
    expect(resolveSkinUiPreset(skin)).toBe('warm-paper')

    skin.id = 'cool-slate'
    expect(resolveSkinUiPreset(skin)).toBe('cool-slate')

    skin.id = 'custom-skin'
    expect(resolveSkinUiPreset(skin)).toBe('classic')

    expect(resolveSkinUiPreset(null)).toBe('classic')
    expect(resolveSkinUiPreset(undefined)).toBe('classic')
  })

  it('ignores presets outside the allowlist', () => {
    const skin = cloneClassic()
    skin.id = 'warm-paper'
    skin.layout.preset = 'future-preset' as SkinUiPreset
    expect(resolveSkinUiPreset(skin)).toBe('warm-paper')

    skin.id = 'custom-skin'
    expect(resolveSkinUiPreset(skin)).toBe('classic')
  })

  it('is exposed on the resolved theme', () => {
    const skin = cloneClassic()
    skin.id = 'custom-skin'
    skin.layout.preset = 'cool-slate'

    expect(resolveSkinTheme(skin, 'light').uiPreset).toBe('cool-slate')
    expect(resolveSkinTheme(CLASSIC_FALLBACK_SKIN, 'dark').uiPreset).toBe(
      'classic',
    )
  })
})

describe('resolveActiveSkin', () => {
  it('selects the active skin and falls back to classic', () => {
    const custom = cloneClassic()
    custom.id = 'custom'
    custom.name = 'Custom'
    const classic = cloneClassic()

    expect(resolveActiveSkin([classic, custom], 'custom')).toBe(custom)
    expect(resolveActiveSkin([classic, custom], 'missing')).toBe(classic)
    expect(resolveActiveSkin([custom], 'missing')).toBe(CLASSIC_FALLBACK_SKIN)
    expect(resolveActiveSkin([classic], null)).toBe(classic)
    expect(resolveActiveSkin([], 'classic')).toBe(CLASSIC_FALLBACK_SKIN)
    expect(resolveActiveSkin(undefined, 'warm-paper')).toBe(
      CLASSIC_FALLBACK_SKIN,
    )
  })
})

describe('createDuplicateSkinDraft', () => {
  it('creates unique ids, resets builtin and deep copies tokens', () => {
    const source = cloneClassic()
    source.id = 'warm-paper'
    source.name = 'Warm Paper'
    source.builtin = true
    source.light.primary_color = '#123456'
    source.layout.card_radius = 16

    const first = createDuplicateSkinDraft(source, ['classic', 'warm-paper'])
    expect(first.id).toBe('warm-paper-custom')
    expect(first.name).toBe('Warm Paper Copy')
    expect(first.builtin).toBe(false)
    expect(first.light).not.toBe(source.light)
    expect(first.dark).not.toBe(source.dark)
    expect(first.layout).not.toBe(source.layout)

    first.light.primary_color = '#ffffff'
    first.layout.card_radius = 4
    expect(source.light.primary_color).toBe('#123456')
    expect(source.layout.card_radius).toBe(16)

    const second = createDuplicateSkinDraft(source, [
      'warm-paper',
      'warm-paper-custom',
    ])
    expect(second.id).toBe('warm-paper-custom-2')

    const third = createDuplicateSkinDraft(source, [
      'warm-paper',
      'warm-paper-custom',
      'warm-paper-custom-2',
    ])
    expect(third.id).toBe('warm-paper-custom-3')

    const longSource = { ...source, id: 'a'.repeat(64) }
    const longDraft = createDuplicateSkinDraft(longSource, [])
    expect(longDraft.id.length).toBeLessThanOrEqual(64)
    expect(isValidSkinId(longDraft.id)).toBe(true)
  })

  it('keeps the resolved layout preset', () => {
    const source = cloneClassic()
    source.id = 'warm-paper'
    source.layout.preset = 'warm-paper'
    expect(createDuplicateSkinDraft(source, []).layout.preset).toBe(
      'warm-paper',
    )

    const legacy = cloneClassic()
    legacy.id = 'cool-slate'
    legacy.layout.preset = null
    expect(createDuplicateSkinDraft(legacy, []).layout.preset).toBe(
      'cool-slate',
    )
  })
})

describe('isValidSkinId', () => {
  it('accepts lowercase identifiers and rejects unsafe ids', () => {
    for (const id of ['classic', 'warm-paper_2', 'a', '0abc', 'a'.repeat(64)]) {
      expect(isValidSkinId(id)).toBe(true)
    }
    for (const id of [
      '',
      'Upper',
      '-leading',
      '_leading',
      'a..b',
      'a/b',
      'a\\b',
      'a b',
      'a\nb',
      'a'.repeat(65),
    ]) {
      expect(isValidSkinId(id)).toBe(false)
    }
  })
})

describe('isValidCssColor', () => {
  it('accepts comma-separated css color formats supported by the backend', () => {
    for (const color of [
      '#fff',
      '#ffff',
      '#ffffff',
      '#FFFFFFFF',
      '#ABC',
      'RGB(10, 20, 30)',
      'rgb(0, 0, 0)',
      'rgb(255,255,255)',
      'rgb(10.5, 20, 30)',
      'rgba(0, 0, 0, 0.5)',
      'rgba(255, 0, 128, 1)',
      'hsl(0, 0%, 0%)',
      'hsl(360, 100%, 50%)',
      'HSL(210, 50%, 40%)',
      'hsla(210, 50%, 40%, 0.25)',
    ]) {
      expect(isValidCssColor(color), color).toBe(true)
    }
  })

  it('rejects malformed and non-color values', () => {
    for (const color of [
      '',
      '   ',
      'red',
      'not-a-color',
      '#ff',
      '#fffff',
      '#gggggg',
      'rgb(256, 0, 0)',
      'rgb(-1, 0, 0)',
      'rgb(0, 0, 101%)',
      'rgb(50%, 50%, 50%)',
      'rgb(10 20 30)',
      'rgb(10,\t20, 30)',
      `rgb(${'0'.repeat(54)}, 0, 0)`,
      'rgba(0, 0, 0, 1.5)',
      'rgba(0, 0, 0, -0.1)',
      'rgba(10, 20, 30)',
      'rgba(10 20 30 / 0.5)',
      'hsl(361, 50%, 40%)',
      'hsl(210, 50, 40%)',
      'hsl(210, 101%, 40%)',
      'hsl(210deg, 50%, 40%)',
      'rgb(1, 2, 3, 4, 5)',
      'rgb(a, b, c)',
      'javascript:alert(1)',
      'rgba(0, 0, 0, 0.5) extra',
    ]) {
      expect(isValidCssColor(color), color).toBe(false)
    }
  })
})

describe('CSS scope wrapping', () => {
  it('wraps scoped css and leaves top-level at-rules unwrapped', () => {
    const css = '.foo { color: red; }'
    const wrapped = wrapCssInjectionWithScope(css)

    expect(wrapped).toContain('@scope ([data-css-injection-root]) to (')
    expect(wrapped).toContain('.monaco-editor')
    expect(wrapped).toContain(css)
    expect(wrapCssInjectionWithScope('  ')).toBe('')
    expect(wrapCssInjectionWithScope(undefined)).toBe('')
    expect(TOP_LEVEL_AT_RULES).toContain('@font-face')

    for (const rule of [
      '@import url("x.css");',
      '@font-face { font-family: x; }',
      '@keyframes spin { to { opacity: 0; } }',
    ]) {
      expect(wrapCssInjectionWithScope(rule)).toBeNull()
      expect(resolveScopedCss(rule, true)).toBe(rule)
    }

    expect(resolveScopedCss(css, false)).toBe(css)
    expect(resolveScopedCss(css, true)).toBe(wrapped)
    expect(resolveScopedCss('', true)).toBe('')
  })
})
