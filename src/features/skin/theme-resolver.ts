import { defaultTheme } from '@/pages/_theme'
import type {
  SkinLayoutTokens,
  SkinPackage,
  SkinPaletteTokens,
  SkinUiPreset,
} from '@/services/bindings'
import { DEFAULT_SKIN_ID, SKIN_SCHEMA_VERSION } from '@/services/skin'

const SKIN_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/
const MAX_SKIN_ID_LENGTH = 64
const MAX_SKIN_NAME_LENGTH = 64
const DEFAULT_CARD_RADIUS = 8
const DEFAULT_SIDEBAR_WIDTH = 200
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const CSS_HEX_PATTERN =
  /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const CSS_NUMBER_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)$/
const DEFAULT_SAFE_COLOR = '#000000'

const CSS_INJECTION_SCOPE_ROOT = '[data-css-injection-root]'
const CSS_INJECTION_SCOPE_LIMIT =
  ':is(.monaco-editor .view-lines, .monaco-editor .view-line, .monaco-editor .margin, .monaco-editor .margin-view-overlays, .monaco-editor .view-overlays, .monaco-editor [class^="mtk"], .monaco-editor [class*=" mtk"])'

export const TOP_LEVEL_AT_RULES = [
  '@charset',
  '@import',
  '@namespace',
  '@font-face',
  '@keyframes',
  '@counter-style',
  '@page',
  '@property',
  '@font-feature-values',
  '@color-profile',
]

export type SkinMode = 'light' | 'dark'

export interface ResolvedSkinTheme {
  skinId: string
  mode: SkinMode
  uiPreset: SkinUiPreset
  palette: SkinPaletteTokens
  muiBackgroundDefault: string
  muiBackgroundPaper: string
  dialogBackground: string
  fontFamily: string
  cardRadius: number
  sidebarWidth: number
  cssVariables: Record<string, string>
  skinCss: string
  userCss: string
}

const classicPalette = (
  primary: string,
  secondary: string,
  primaryText: string,
  secondaryText: string,
  info: string,
  error: string,
  warning: string,
  success: string,
  background: string,
  surface: string,
  sidebar: string,
  divider: string,
  selection: string,
  scroller: string,
  windowBorder: string,
): SkinPaletteTokens => ({
  primary_color: primary,
  secondary_color: secondary,
  primary_text: primaryText,
  secondary_text: secondaryText,
  info_color: info,
  error_color: error,
  warning_color: warning,
  success_color: success,
  background_color: background,
  surface_color: surface,
  sidebar_color: sidebar,
  divider_color: divider,
  selection_color: selection,
  scroller_color: scroller,
  window_border_color: windowBorder,
})

export const CLASSIC_FALLBACK_SKIN: SkinPackage = {
  schema_version: SKIN_SCHEMA_VERSION,
  id: DEFAULT_SKIN_ID,
  name: 'Classic',
  description: 'Default Clash Verge Rev appearance',
  author: null,
  version: null,
  builtin: true,
  light: classicPalette(
    '#007AFF',
    '#FC9B76',
    '#000000',
    '#3C3C4399',
    '#007AFF',
    '#FF3B30',
    '#FF9500',
    '#06943D',
    '#F5F5F5',
    '#FFFFFF',
    '#F5F5F5',
    'rgba(0, 0, 0, 0.06)',
    '#F5F5F5',
    '#90939980',
    '#CCCCCC',
  ),
  dark: classicPalette(
    '#0A84FF',
    '#FF9F0A',
    '#FFFFFF',
    '#EBEBF599',
    '#0A84FF',
    '#FF453A',
    '#FF9F0A',
    '#30D158',
    '#2E303D',
    '#282A36',
    '#2E303D',
    'rgba(255, 255, 255, 0.06)',
    '#3E3E3E',
    '#555555',
    '#1E1E1E',
  ),
  layout: {
    card_radius: DEFAULT_CARD_RADIUS,
    font_family: null,
    sidebar_width: null,
    preset: 'classic',
  },
  custom_css: null,
}

export const isValidSkinId = (id: string): boolean => SKIN_ID_PATTERN.test(id)

export const SKIN_UI_PRESETS: readonly SkinUiPreset[] = [
  'classic',
  'warm-paper',
  'cool-slate',
]

export const PRESET_LABEL_KEYS = {
  classic: 'settings.components.verge.skin.builtinSkins.classic.name',
  'warm-paper': 'settings.components.verge.skin.builtinSkins.warmPaper.name',
  'cool-slate': 'settings.components.verge.skin.builtinSkins.coolSlate.name',
} as const satisfies Record<SkinUiPreset, string>

export const isSkinUiPreset = (value: unknown): value is SkinUiPreset =>
  SKIN_UI_PRESETS.includes(value as SkinUiPreset)

export const resolveSkinUiPreset = (
  skin: SkinPackage | null | undefined,
): SkinUiPreset => {
  const preset = skin?.layout?.preset
  if (isSkinUiPreset(preset)) {
    return preset
  }
  if (skin?.id === 'warm-paper') {
    return 'warm-paper'
  }
  if (skin?.id === 'cool-slate') {
    return 'cool-slate'
  }
  return 'classic'
}

const isNonEmptyText = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0

const parseNumber = (token: string): number | null => {
  const trimmed = token.trim()
  if (!CSS_NUMBER_PATTERN.test(trimmed)) {
    return null
  }
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

const isValidRgbChannel = (token: string): boolean => {
  const value = parseNumber(token)
  return value !== null && value >= 0 && value <= 255
}

const isValidPercentage = (token: string): boolean => {
  const trimmed = token.trim()
  if (!trimmed.endsWith('%')) {
    return false
  }
  const value = parseNumber(trimmed.slice(0, -1))
  return value !== null && value >= 0 && value <= 100
}

const isValidAlpha = (token: string): boolean => {
  const value = parseNumber(token)
  return value !== null && value >= 0 && value <= 1
}

const isValidHue = (token: string): boolean => {
  const value = parseNumber(token)
  return value !== null && value >= 0 && value <= 360
}

const isValidColorFunction = (name: string, body: string): boolean => {
  const args = body.split(',').map((part) => part.trim())
  if (args.some((arg) => arg.length === 0)) {
    return false
  }
  if (name === 'rgb') {
    return args.length === 3 && args.every(isValidRgbChannel)
  }
  if (name === 'rgba') {
    return (
      args.length === 4 &&
      args.slice(0, 3).every(isValidRgbChannel) &&
      isValidAlpha(args[3])
    )
  }
  if (name === 'hsl') {
    return (
      args.length === 3 &&
      isValidHue(args[0]) &&
      isValidPercentage(args[1]) &&
      isValidPercentage(args[2])
    )
  }
  if (name === 'hsla') {
    return (
      args.length === 4 &&
      isValidHue(args[0]) &&
      isValidPercentage(args[1]) &&
      isValidPercentage(args[2]) &&
      isValidAlpha(args[3])
    )
  }
  return false
}

const hasControlCharacter = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code < 0x20 || code === 0x7f) {
      return true
    }
  }
  return false
}

export const isValidCssColor = (value: string): boolean => {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 64 || hasControlCharacter(trimmed)) {
    return false
  }
  if (CSS_HEX_PATTERN.test(trimmed)) {
    return true
  }
  const openIndex = trimmed.indexOf('(')
  if (openIndex <= 0 || !trimmed.endsWith(')')) {
    return false
  }
  const name = trimmed.slice(0, openIndex).trim().toLowerCase()
  const body = trimmed.slice(openIndex + 1, -1)
  return isValidColorFunction(name, body)
}

const normalizeCssColor = (value: string): string => {
  const trimmed = value.trim()
  if (!isValidCssColor(trimmed)) {
    return DEFAULT_SAFE_COLOR
  }
  const openIndex = trimmed.indexOf('(')
  if (openIndex === -1) {
    return trimmed
  }
  const name = trimmed.slice(0, openIndex).trim().toLowerCase()
  return `${name}${trimmed.slice(openIndex)}`
}

const withAlpha = (color: string, opacity: number): string => {
  const trimmed = color.trim()
  const hex = /^#([0-9a-fA-F]{6})$/.exec(trimmed)
  if (hex) {
    const value = Number.parseInt(hex[1], 16)
    const red = (value >> 16) & 0xff
    const green = (value >> 8) & 0xff
    const blue = value & 0xff
    return `rgba(${red}, ${green}, ${blue}, ${opacity})`
  }
  if (trimmed.startsWith('rgb(')) {
    return trimmed.replace('rgb(', 'rgba(').replace(')', `, ${opacity})`)
  }
  return trimmed
}

const resolveFontFamily = (
  skinLayout: SkinLayoutTokens,
  legacySetting: IVergeConfig['theme_setting'],
): string => {
  const baseFont = defaultTheme.font_family
  const skinFont = isNonEmptyText(skinLayout.font_family)
    ? skinLayout.font_family
    : undefined
  const legacyFont = isNonEmptyText(legacySetting?.font_family)
    ? legacySetting.font_family
    : undefined
  if (legacyFont) {
    return `${legacyFont}, ${skinFont ?? baseFont}`
  }
  return skinFont ? `${skinFont}, ${baseFont}` : baseFont
}

const LEGACY_COLOR_FIELDS = [
  'primary_color',
  'secondary_color',
  'primary_text',
  'secondary_text',
  'info_color',
  'error_color',
  'warning_color',
  'success_color',
] as const

const resolvePalette = (
  skin: SkinPackage,
  mode: SkinMode,
  legacySetting: IVergeConfig['theme_setting'],
): SkinPaletteTokens => {
  const base = CLASSIC_FALLBACK_SKIN[mode]
  const skinPalette = skin?.[mode]
  const palette: SkinPaletteTokens = { ...base }
  for (const key of Object.keys(base) as Array<keyof SkinPaletteTokens>) {
    const value = skinPalette?.[key]
    const candidate =
      isNonEmptyText(value) && isValidCssColor(value) ? value : base[key]
    palette[key] = normalizeCssColor(candidate)
  }
  for (const key of LEGACY_COLOR_FIELDS) {
    const value = legacySetting?.[key]
    if (isNonEmptyText(value) && isValidCssColor(value)) {
      palette[key] = normalizeCssColor(value)
    }
  }
  return palette
}

export const resolveSkinTheme = (
  skin: SkinPackage,
  mode: SkinMode,
  legacySetting?: IVergeConfig['theme_setting'],
  supportsScope = false,
): ResolvedSkinTheme => {
  const palette = resolvePalette(skin, mode, legacySetting)
  const skinId = skin?.id ?? DEFAULT_SKIN_ID
  const isClassic = skinId === DEFAULT_SKIN_ID
  const skinLayout = skin?.layout ?? CLASSIC_FALLBACK_SKIN.layout
  const cardRadius =
    typeof skinLayout.card_radius === 'number'
      ? skinLayout.card_radius
      : DEFAULT_CARD_RADIUS
  const sidebarWidth =
    typeof skinLayout.sidebar_width === 'number'
      ? skinLayout.sidebar_width
      : DEFAULT_SIDEBAR_WIDTH
  const fontFamily = resolveFontFamily(skinLayout, legacySetting)
  const skinCss = resolveScopedCss(skin?.custom_css ?? undefined, supportsScope)
  const userCss = resolveScopedCss(legacySetting?.css_injection, supportsScope)
  const pageBackground = isClassic
    ? mode === 'light'
      ? '#ECECEC'
      : '#1e1f27'
    : palette.background_color
  const pageContainerBackground = isClassic
    ? mode === 'light'
      ? '#FFFFFF'
      : '#1e1f27'
    : palette.background_color
  const backgroundVar = isClassic
    ? mode === 'light'
      ? '#ECECEC'
      : '#2E303D'
    : palette.background_color
  const surface = isClassic
    ? mode === 'light'
      ? '#FFFFFF'
      : '#282A36'
    : palette.surface_color
  const muiBackgroundDefault = palette.background_color
  const muiBackgroundPaper = isClassic
    ? palette.background_color
    : palette.surface_color
  const dialogBackground = isClassic
    ? mode === 'light'
      ? '#FFFFFF'
      : '#2E303D'
    : palette.surface_color
  const cardBorder = isClassic ? 'none' : `1px solid ${palette.divider_color}`
  const scrollbarBackground = isClassic
    ? mode === 'light'
      ? '#F1F1F1'
      : '#2E303D'
    : palette.background_color
  const scrollbarThumb = isClassic
    ? mode === 'light'
      ? '#C1C1C1'
      : '#555555'
    : palette.scroller_color
  const cssVariables: Record<string, string> = {
    '--background-color': backgroundVar,
    '--divider-color': palette.divider_color,
    '--selection-color': palette.selection_color,
    '--scroller-color': palette.scroller_color,
    '--primary-main': palette.primary_color,
    '--background-color-alpha': withAlpha(palette.primary_color, 0.1),
    '--window-border-color': palette.window_border_color,
    '--scrollbar-bg': scrollbarBackground,
    '--scrollbar-thumb': scrollbarThumb,
    '--cv-bg': pageBackground,
    '--cv-page-bg': pageBackground,
    '--cv-page-container-bg': pageContainerBackground,
    '--cv-surface': surface,
    '--cv-sidebar-bg': palette.sidebar_color,
    '--cv-divider': palette.divider_color,
    '--cv-border-strong': palette.window_border_color,
    '--cv-card-border': cardBorder,
    '--cv-card-radius': `${cardRadius}px`,
    '--cv-sidebar-width': `${sidebarWidth}px`,
    '--cv-text-primary': palette.primary_text,
    '--cv-text-secondary': palette.secondary_text,
    '--border-radius': `${cardRadius}px`,
    '--text-primary': palette.primary_text,
  }
  return {
    skinId,
    mode,
    uiPreset: resolveSkinUiPreset(skin),
    palette,
    muiBackgroundDefault,
    muiBackgroundPaper,
    dialogBackground,
    fontFamily,
    cardRadius,
    sidebarWidth,
    cssVariables,
    skinCss,
    userCss,
  }
}

export const resolveActiveSkin = (
  skins: readonly SkinPackage[] | undefined,
  activeSkinId: string | null | undefined,
): SkinPackage => {
  const list = skins ?? []
  if (activeSkinId) {
    const active = list.find((skin) => skin.id === activeSkinId)
    if (active) {
      return active
    }
  }
  const classic = list.find((skin) => skin.id === DEFAULT_SKIN_ID)
  return classic ?? CLASSIC_FALLBACK_SKIN
}

export const createDuplicateSkinDraft = (
  source: SkinPackage,
  existingIds: readonly string[],
): SkinPackage => {
  const takenIds = new Set(existingIds)
  takenIds.add(source.id)
  const buildId = (suffix: string) =>
    `${source.id.slice(0, MAX_SKIN_ID_LENGTH - suffix.length)}${suffix}`
  let candidate = buildId('-custom')
  let index = 2
  while (takenIds.has(candidate)) {
    candidate = buildId(`-custom-${index}`)
    index += 1
  }
  const copyName = `${source.name} Copy`
  const name =
    copyName.length > MAX_SKIN_NAME_LENGTH
      ? `${source.name.slice(0, MAX_SKIN_NAME_LENGTH - 5)} Copy`
      : copyName
  return {
    ...source,
    schema_version: SKIN_SCHEMA_VERSION,
    id: candidate,
    name,
    builtin: false,
    light: { ...source.light },
    dark: { ...source.dark },
    layout: {
      ...source.layout,
      preset: source.layout.preset ?? resolveSkinUiPreset(source),
    },
  }
}

export const wrapCssInjectionWithScope = (css?: string): string | null => {
  if (!css?.trim()) {
    return ''
  }
  const lowerCss = css.toLowerCase()
  const hasTopLevelOnlyRule = TOP_LEVEL_AT_RULES.some((rule) =>
    lowerCss.includes(rule),
  )
  if (hasTopLevelOnlyRule) {
    return null
  }
  return `@scope (${CSS_INJECTION_SCOPE_ROOT}) to (${CSS_INJECTION_SCOPE_LIMIT} > *) {
${css}
}`
}

export const resolveScopedCss = (
  css: string | null | undefined,
  supportsScope: boolean,
): string => {
  if (!css?.trim()) {
    return ''
  }
  if (!supportsScope) {
    return css
  }
  return wrapCssInjectionWithScope(css) ?? css
}

export const isHexColor = (color: string): boolean =>
  HEX_COLOR_PATTERN.test(color)
