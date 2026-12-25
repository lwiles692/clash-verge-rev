import { EditRounded } from '@mui/icons-material'
import {
  Box,
  Button,
  MenuItem,
  Slider,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BaseDialog } from '@/components/base'
import { EditorViewer } from '@/components/profile/editor-viewer'
import {
  isSkinUiPreset,
  isValidCssColor,
  isValidSkinId,
  resolveSkinUiPreset,
  SKIN_UI_PRESETS,
} from '@/features/skin/theme-resolver'
import { showNotice } from '@/services/notice-service'
import {
  SKIN_SCHEMA_VERSION,
  type SkinPackage,
  type SkinPaletteTokens,
  type SkinUiPreset,
} from '@/services/skin'

interface Props {
  open: boolean
  sessionId: number
  mode: 'create' | 'edit'
  initialSkin: SkinPackage
  existingIds: readonly string[]
  onClose: (sessionId: number) => void
  onSave: (skin: SkinPackage, allowOverwrite: boolean) => Promise<void>
}

type PaletteMode = 'light' | 'dark'

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i
const PRESET_LABEL_KEYS = {
  classic: 'settings.components.verge.skin.builtinSkins.classic.name',
  'warm-paper': 'settings.components.verge.skin.builtinSkins.warmPaper.name',
  'cool-slate': 'settings.components.verge.skin.builtinSkins.coolSlate.name',
} as const satisfies Record<SkinUiPreset, string>
const PALETTE_MODES: readonly PaletteMode[] = ['light', 'dark']
const PALETTE_KEYS: readonly (keyof SkinPaletteTokens)[] = [
  'primary_color',
  'secondary_color',
  'primary_text',
  'secondary_text',
  'info_color',
  'error_color',
  'warning_color',
  'success_color',
  'background_color',
  'surface_color',
  'sidebar_color',
  'divider_color',
  'selection_color',
  'scroller_color',
  'window_border_color',
]

export function SkinEditorDialog({
  open,
  sessionId,
  mode,
  initialSkin,
  existingIds,
  onClose,
  onSave,
}: Props) {
  const { t } = useTranslation()
  const isEditing = mode === 'edit'

  const [draft, setDraft] = useState<SkinPackage>(() => ({
    ...initialSkin,
    layout: { ...initialSkin.layout, preset: resolveSkinUiPreset(initialSkin) },
  }))
  const [paletteMode, setPaletteMode] = useState<PaletteMode>('light')
  const [error, setError] = useState<string | null>(null)
  const [invalidColorKeys, setInvalidColorKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [saving, setSaving] = useState(false)
  const [cssOpen, setCssOpen] = useState(false)
  const [cssValue, setCssValue] = useState(initialSkin.custom_css ?? '')
  const [cssSavedValue, setCssSavedValue] = useState(
    initialSkin.custom_css ?? '',
  )
  const saveSessionRef = useRef(0)

  const updatePalette = (key: keyof SkinPaletteTokens, value: string) => {
    setDraft((prev) => ({
      ...prev,
      [paletteMode]: { ...prev[paletteMode], [key]: value },
    }))
    const errorKey = `${paletteMode}:${key}`
    setInvalidColorKeys((prev) => {
      if (!prev.has(errorKey)) return prev
      const next = new Set(prev)
      next.delete(errorKey)
      return next
    })
  }

  const paletteLabels: Record<keyof SkinPaletteTokens, string> = {
    primary_color: t('settings.components.verge.skin.fields.primaryColor'),
    secondary_color: t('settings.components.verge.skin.fields.secondaryColor'),
    primary_text: t('settings.components.verge.skin.fields.primaryText'),
    secondary_text: t('settings.components.verge.skin.fields.secondaryText'),
    info_color: t('settings.components.verge.skin.fields.infoColor'),
    error_color: t('settings.components.verge.skin.fields.errorColor'),
    warning_color: t('settings.components.verge.skin.fields.warningColor'),
    success_color: t('settings.components.verge.skin.fields.successColor'),
    background_color: t(
      'settings.components.verge.skin.fields.backgroundColor',
    ),
    surface_color: t('settings.components.verge.skin.fields.surfaceColor'),
    sidebar_color: t('settings.components.verge.skin.fields.sidebarColor'),
    divider_color: t('settings.components.verge.skin.fields.dividerColor'),
    selection_color: t('settings.components.verge.skin.fields.selectionColor'),
    scroller_color: t('settings.components.verge.skin.fields.scrollerColor'),
    window_border_color: t(
      'settings.components.verge.skin.fields.windowBorderColor',
    ),
  }

  const openCssEditor = () => {
    const currentCss = draft.custom_css ?? ''
    setCssValue(currentCss)
    setCssSavedValue(currentCss)
    setCssOpen(true)
  }

  const handleSaveCss = () => {
    setDraft((prev) => ({ ...prev, custom_css: cssValue }))
    setCssSavedValue(cssValue)
  }

  const handleClose = () => {
    if (saving) return
    onClose(sessionId)
  }

  const validate = () => {
    const id = draft.id.trim()
    if (!isValidSkinId(id)) {
      return t('settings.components.verge.skin.editor.validation.invalidId')
    }
    if (!isEditing && existingIds.includes(id)) {
      return t('settings.components.verge.skin.editor.validation.duplicateId')
    }
    if (!draft.name.trim()) {
      return t('settings.components.verge.skin.editor.validation.nameRequired')
    }
    const radius = draft.layout.card_radius
    if (!Number.isInteger(radius) || radius < 0 || radius > 32) {
      return t('settings.components.verge.skin.editor.validation.cardRadius')
    }
    const width = draft.layout.sidebar_width
    if (
      width != null &&
      (!Number.isInteger(width) || width < 160 || width > 320)
    ) {
      return t('settings.components.verge.skin.editor.validation.sidebarWidth')
    }
    const preset = draft.layout.preset
    if (preset != null && !isSkinUiPreset(preset)) {
      return t('settings.components.verge.skin.editor.validation.layoutPreset')
    }

    const invalidKeys: string[] = []
    let firstInvalidMode: PaletteMode | null = null
    for (const palette of PALETTE_MODES) {
      for (const key of PALETTE_KEYS) {
        if (!isValidCssColor(draft[palette][key])) {
          invalidKeys.push(`${palette}:${key}`)
          firstInvalidMode ??= palette
        }
      }
    }
    if (invalidKeys.length > 0) {
      setInvalidColorKeys(new Set(invalidKeys))
      if (firstInvalidMode) setPaletteMode(firstInvalidMode)
      return t('settings.components.verge.skin.editor.validation.invalidColor')
    }
    setInvalidColorKeys(new Set())
    return null
  }

  const handleSave = async () => {
    if (saving) return
    const message = validate()
    if (message) {
      setError(message)
      return
    }
    setError(null)
    const payload: SkinPackage = {
      ...draft,
      schema_version: SKIN_SCHEMA_VERSION,
      id: draft.id.trim(),
      name: draft.name.trim(),
      description: draft.description?.trim() || null,
      author: draft.author?.trim() || null,
      version: draft.version?.trim() || null,
      builtin: false,
      layout: {
        card_radius: draft.layout.card_radius,
        font_family: draft.layout.font_family?.trim() || null,
        sidebar_width: draft.layout.sidebar_width,
        preset: resolveSkinUiPreset(draft),
      },
      custom_css: draft.custom_css?.trim() ? draft.custom_css : null,
    }
    const requestId = saveSessionRef.current + 1
    saveSessionRef.current = requestId
    setSaving(true)
    try {
      await onSave(payload, isEditing)
      if (saveSessionRef.current !== requestId) return
      showNotice.success('settings.components.verge.skin.notifications.saved')
      onClose(sessionId)
    } catch (err) {
      if (saveSessionRef.current === requestId) showNotice.error(err)
    } finally {
      if (saveSessionRef.current === requestId) setSaving(false)
    }
  }

  const radius = draft.layout.card_radius
  const radiusValue = Number.isNaN(radius)
    ? 0
    : Math.min(Math.max(radius, 0), 32)
  const sidebarWidth = draft.layout.sidebar_width

  return (
    <BaseDialog
      open={open}
      title={
        isEditing
          ? t('settings.components.verge.skin.editor.titleEdit')
          : t('settings.components.verge.skin.editor.titleNew')
      }
      okBtn={t('shared.actions.save')}
      cancelBtn={t('shared.actions.cancel')}
      loading={saving}
      contentSx={{ width: 640, maxWidth: '90vw', maxHeight: '68vh', pb: 1 }}
      onClose={handleClose}
      onCancel={handleClose}
      onOk={handleSave}
    >
      <Stack spacing={2} sx={{ pt: 1 }}>
        {error && (
          <Typography variant="body2" color="error">
            {error}
          </Typography>
        )}

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 1.5,
          }}
        >
          <TextField
            size="small"
            disabled={saving}
            label={t('settings.components.verge.skin.fields.id')}
            value={draft.id}
            placeholder={t(
              'settings.components.verge.skin.editor.placeholders.id',
            )}
            slotProps={{
              input: { readOnly: isEditing },
            }}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, id: e.target.value }))
            }
          />
          <TextField
            size="small"
            disabled={saving}
            label={t('settings.components.verge.skin.fields.name')}
            value={draft.name}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, name: e.target.value }))
            }
          />
          <TextField
            size="small"
            disabled={saving}
            label={t('settings.components.verge.skin.fields.description')}
            value={draft.description ?? ''}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, description: e.target.value }))
            }
          />
          <TextField
            size="small"
            disabled={saving}
            label={t('settings.components.verge.skin.fields.author')}
            value={draft.author ?? ''}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, author: e.target.value }))
            }
          />
          <TextField
            size="small"
            disabled={saving}
            label={t('settings.components.verge.skin.fields.version')}
            value={draft.version ?? ''}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, version: e.target.value }))
            }
          />
        </Box>

        <Box>
          <Tabs
            value={paletteMode}
            onChange={(_, value) => setPaletteMode(value as PaletteMode)}
            textColor="primary"
            indicatorColor="primary"
          >
            <Tab
              value="light"
              disabled={saving}
              label={t('settings.components.verge.skin.palette.light')}
              sx={{ px: 2 }}
            />
            <Tab
              value="dark"
              disabled={saving}
              label={t('settings.components.verge.skin.palette.dark')}
              sx={{ px: 2 }}
            />
          </Tabs>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: 1.25,
              mt: 1.5,
            }}
          >
            {PALETTE_KEYS.map((key) => {
              const label = paletteLabels[key]
              const value = draft[paletteMode][key]
              const isHex = HEX_COLOR_PATTERN.test(value)
              const hasError = invalidColorKeys.has(`${paletteMode}:${key}`)
              return (
                <Box
                  key={key}
                  sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
                >
                  <Box
                    sx={{
                      width: 18,
                      height: 18,
                      flexShrink: 0,
                      borderRadius: '50%',
                      backgroundColor: value,
                      border: '1px solid',
                      borderColor: hasError ? 'error.main' : 'divider',
                    }}
                  />
                  <input
                    type="color"
                    disabled={saving}
                    aria-label={label}
                    value={isHex ? value : '#000000'}
                    onChange={(e) => updatePalette(key, e.target.value)}
                    style={{
                      width: 28,
                      height: 28,
                      padding: 0,
                      border: 'none',
                      background: 'none',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  />
                  <TextField
                    size="small"
                    disabled={saving}
                    label={label}
                    value={value}
                    error={hasError}
                    helperText={
                      hasError
                        ? t(
                            'settings.components.verge.skin.editor.validation.invalidColor',
                          )
                        : undefined
                    }
                    sx={{ flex: 1 }}
                    onChange={(e) => updatePalette(key, e.target.value)}
                  />
                </Box>
              )
            })}
          </Box>
        </Box>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 1.5,
          }}
        >
          <Box>
            <TextField
              size="small"
              fullWidth
              disabled={saving}
              type="number"
              label={t('settings.components.verge.skin.fields.cardRadius')}
              value={Number.isNaN(radius) ? '' : radius}
              slotProps={{ htmlInput: { min: 0, max: 32, step: 1 } }}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  layout: {
                    ...prev.layout,
                    card_radius:
                      e.target.value === ''
                        ? Number.NaN
                        : Number(e.target.value),
                  },
                }))
              }
            />
            <Slider
              size="small"
              disabled={saving}
              min={0}
              max={32}
              step={1}
              value={radiusValue}
              onChange={(_, value) =>
                setDraft((prev) => ({
                  ...prev,
                  layout: { ...prev.layout, card_radius: value as number },
                }))
              }
            />
          </Box>
          <TextField
            size="small"
            select
            disabled={saving}
            label={t('settings.components.verge.skin.fields.layoutPreset')}
            value={resolveSkinUiPreset(draft)}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                layout: {
                  ...prev.layout,
                  preset: e.target.value as SkinUiPreset,
                },
              }))
            }
          >
            {SKIN_UI_PRESETS.map((preset) => (
              <MenuItem key={preset} value={preset}>
                {t(PRESET_LABEL_KEYS[preset])}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            disabled={saving}
            type="number"
            label={t('settings.components.verge.skin.fields.sidebarWidth')}
            value={
              sidebarWidth === null || Number.isNaN(sidebarWidth)
                ? ''
                : sidebarWidth
            }
            placeholder={t(
              'settings.components.verge.skin.editor.placeholders.sidebarWidth',
            )}
            slotProps={{ htmlInput: { min: 160, max: 320, step: 1 } }}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                layout: {
                  ...prev.layout,
                  sidebar_width:
                    e.target.value === '' ? null : Number(e.target.value),
                },
              }))
            }
          />
          <TextField
            size="small"
            disabled={saving}
            label={t('settings.components.verge.skin.fields.fontFamily')}
            value={draft.layout.font_family ?? ''}
            placeholder={t(
              'settings.components.verge.skin.editor.placeholders.fontFamily',
            )}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                layout: {
                  ...prev.layout,
                  font_family: e.target.value === '' ? null : e.target.value,
                },
              }))
            }
          />
        </Box>

        <Box
          data-setting-target="settings.components.verge.skin.fields.customCss"
          sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
        >
          <Typography variant="body2" sx={{ flex: 1 }}>
            {t('settings.components.verge.skin.fields.customCss')}
          </Typography>
          <Button
            size="small"
            variant="outlined"
            disabled={saving}
            startIcon={<EditRounded />}
            onClick={openCssEditor}
          >
            {t('settings.components.verge.skin.actions.editCss')}
          </Button>
        </Box>
      </Stack>

      {cssOpen && (
        <EditorViewer
          open={true}
          title={t(
            'settings.components.verge.skin.editor.dialogs.editCssTitle',
          )}
          value={cssValue}
          language="css"
          path={`${draft.id || 'skin'}-css.css`}
          dirty={cssValue !== cssSavedValue}
          onChange={setCssValue}
          onSave={handleSaveCss}
          onClose={() => setCssOpen(false)}
        />
      )}
    </BaseDialog>
  )
}
