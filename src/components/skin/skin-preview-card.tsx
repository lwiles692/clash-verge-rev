import {
  CheckRounded,
  ContentCopyRounded,
  DeleteRounded,
  DownloadRounded,
  EditRounded,
  PlayArrowRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardActions,
  Chip,
  IconButton,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material'
import { useTranslation } from 'react-i18next'

import { resolveSkinUiPreset } from '@/features/skin/theme-resolver'
import type {
  SkinPackage,
  SkinPaletteTokens,
  SkinUiPreset,
} from '@/services/skin'

const NAV_LINES = [
  { id: 'nav-a', width: '85%' },
  { id: 'nav-b', width: '60%' },
  { id: 'nav-c', width: '85%' },
]

const TABLE_ROWS = ['row-a', 'row-b', 'row-c']

interface PresetPreviewProps {
  preset: SkinUiPreset
  tokens: SkinPaletteTokens
  radius: number
  sidebarWidth: string
}

function ClassicPreview({ tokens, radius, sidebarWidth }: PresetPreviewProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        height: 104,
        backgroundColor: tokens.background_color,
        border: `1px solid ${tokens.divider_color}`,
        borderRadius: 1.5,
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          width: sidebarWidth,
          flexShrink: 0,
          backgroundColor: tokens.sidebar_color,
          borderRight: `1px solid ${tokens.divider_color}`,
          p: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.75,
        }}
      >
        <Box
          sx={{
            height: 6,
            width: '70%',
            borderRadius: 1,
            backgroundColor: tokens.primary_color,
          }}
        />
        {NAV_LINES.map((line) => (
          <Box
            key={line.id}
            sx={{
              height: 4,
              width: line.width,
              borderRadius: 1,
              backgroundColor: tokens.primary_text,
              opacity: 0.35,
            }}
          />
        ))}
      </Box>
      <Box
        sx={{
          flex: 1,
          p: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.75,
        }}
      >
        <Box
          sx={{
            height: 6,
            width: '45%',
            borderRadius: 1,
            backgroundColor: tokens.primary_text,
            opacity: 0.75,
          }}
        />
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 0.75,
            flex: 1,
          }}
        >
          {['card-a', 'card-b'].map((id) => (
            <Box
              key={id}
              sx={{
                backgroundColor: tokens.surface_color,
                border: `1px solid ${tokens.divider_color}`,
                borderRadius: `${radius}px`,
              }}
            />
          ))}
        </Box>
        <Box
          sx={{
            height: 6,
            width: 36,
            borderRadius: 3,
            backgroundColor: tokens.primary_color,
          }}
        />
      </Box>
    </Box>
  )
}

function WarmPaperPreview({
  tokens,
  radius,
  sidebarWidth,
}: PresetPreviewProps) {
  const bento = {
    backgroundColor: tokens.surface_color,
    border: `1px solid ${tokens.divider_color}`,
    borderRadius: `${radius}px`,
    boxShadow: '0 1px 3px rgba(24, 28, 35, 0.08)',
  }
  return (
    <Box
      sx={{
        display: 'flex',
        height: 104,
        gap: 0.75,
        p: 0.75,
        backgroundColor: tokens.background_color,
        border: `1px solid ${tokens.divider_color}`,
        borderRadius: 2,
      }}
    >
      <Box
        sx={{
          width: sidebarWidth,
          flexShrink: 0,
          backgroundColor: tokens.sidebar_color,
          border: `1px solid ${tokens.divider_color}`,
          borderRadius: `${radius}px`,
          p: 0.75,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
        }}
      >
        <Box
          sx={{
            height: 5,
            width: '65%',
            borderRadius: 999,
            backgroundColor: tokens.primary_color,
          }}
        />
        {NAV_LINES.slice(0, 2).map((line) => (
          <Box
            key={line.id}
            sx={{
              height: 6,
              borderRadius: 999,
              backgroundColor: tokens.primary_text,
              opacity: 0.14,
            }}
          />
        ))}
      </Box>
      <Box
        sx={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gridTemplateRows: '1.2fr 1fr',
          gap: 0.75,
        }}
      >
        <Box sx={{ ...bento, gridColumn: 'span 2' }} />
        <Box sx={bento} />
        <Box sx={bento} />
      </Box>
    </Box>
  )
}

function CoolSlatePreview({ tokens, sidebarWidth }: PresetPreviewProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: 104,
        backgroundColor: tokens.background_color,
        border: `1px solid ${tokens.divider_color}`,
        borderRadius: 1,
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          height: 14,
          flexShrink: 0,
          px: 0.75,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          backgroundColor: tokens.surface_color,
          borderBottom: `1px solid ${tokens.divider_color}`,
        }}
      >
        <Box
          sx={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            backgroundColor: tokens.primary_color,
          }}
        />
        <Box
          sx={{
            height: 4,
            width: '30%',
            borderRadius: 1,
            backgroundColor: tokens.primary_text,
            opacity: 0.6,
          }}
        />
      </Box>
      <Box sx={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <Box
          sx={{
            width: sidebarWidth,
            flexShrink: 0,
            p: 0.75,
            display: 'flex',
            flexDirection: 'column',
            gap: 0.5,
            backgroundColor: tokens.sidebar_color,
            borderRight: `1px solid ${tokens.divider_color}`,
          }}
        >
          {NAV_LINES.map((line) => (
            <Box
              key={line.id}
              sx={{
                height: 4,
                width: line.width,
                borderRadius: 1,
                backgroundColor: tokens.primary_text,
                opacity: 0.3,
              }}
            />
          ))}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, p: 0.75 }}>
          <Box
            sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.75 }}
          >
            {['panel-a', 'panel-b'].map((id) => (
              <Box
                key={id}
                sx={{
                  height: 22,
                  backgroundColor: tokens.surface_color,
                  border: `1px solid ${tokens.divider_color}`,
                  borderRadius: 0.5,
                }}
              />
            ))}
          </Box>
          <Box sx={{ mt: 0.5 }}>
            {TABLE_ROWS.map((id) => (
              <Box
                key={id}
                sx={{
                  height: 9,
                  borderBottom: `1px solid ${tokens.divider_color}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                }}
              >
                <Box
                  sx={{
                    height: 3,
                    flex: 1,
                    borderRadius: 1,
                    backgroundColor: tokens.primary_text,
                    opacity: 0.22,
                  }}
                />
                <Box
                  sx={{
                    height: 3,
                    width: '18%',
                    borderRadius: 1,
                    backgroundColor: tokens.primary_color,
                    opacity: 0.5,
                  }}
                />
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

function SkinPreviewArt(props: PresetPreviewProps) {
  if (props.preset === 'warm-paper') return <WarmPaperPreview {...props} />
  if (props.preset === 'cool-slate') return <CoolSlatePreview {...props} />
  return <ClassicPreview {...props} />
}

interface Props {
  skin: SkinPackage
  active: boolean
  applying: boolean
  applyDisabled: boolean
  onApply: () => void
  onDuplicate: () => void
  onEdit?: () => void
  onExport: () => void
  onDelete?: () => void
}

export function SkinPreviewCard({
  skin,
  active,
  applying,
  applyDisabled,
  onApply,
  onDuplicate,
  onEdit,
  onExport,
  onDelete,
}: Props) {
  const { t } = useTranslation()
  const { palette } = useTheme()
  const tokens = palette.mode === 'dark' ? skin.dark : skin.light
  const radius = Math.min(Math.max(skin.layout.card_radius, 0), 16)
  const sidebarWidth = skin.layout.sidebar_width
    ? `${Math.round(((skin.layout.sidebar_width - 160) / 160) * 14 + 24)}%`
    : '28%'

  let name = skin.name
  let description = skin.description ?? ''
  if (skin.builtin) {
    if (skin.id === 'classic') {
      name = t('settings.components.verge.skin.builtinSkins.classic.name')
      description = t(
        'settings.components.verge.skin.builtinSkins.classic.description',
      )
    } else if (skin.id === 'warm-paper') {
      name = t('settings.components.verge.skin.builtinSkins.warmPaper.name')
      description = t(
        'settings.components.verge.skin.builtinSkins.warmPaper.description',
      )
    } else if (skin.id === 'cool-slate') {
      name = t('settings.components.verge.skin.builtinSkins.coolSlate.name')
      description = t(
        'settings.components.verge.skin.builtinSkins.coolSlate.description',
      )
    }
  }

  const colorDots = [
    { id: 'primary', color: tokens.primary_color },
    { id: 'secondary', color: tokens.secondary_color },
    { id: 'info', color: tokens.info_color },
    { id: 'error', color: tokens.error_color },
    { id: 'warning', color: tokens.warning_color },
    { id: 'success', color: tokens.success_color },
  ]

  return (
    <Card
      variant="outlined"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        borderColor: active ? 'primary.main' : 'divider',
      }}
    >
      <CardActionArea
        onClick={onApply}
        disabled={active || applying || applyDisabled}
        aria-label={name}
        sx={{ p: 1.5, flex: 1, alignItems: 'stretch' }}
      >
        <Box
          sx={{
            height: 104,
            display: 'flex',
            '& > *': { width: '100%' },
          }}
        >
          <SkinPreviewArt
            preset={resolveSkinUiPreset(skin)}
            tokens={tokens}
            radius={radius}
            sidebarWidth={sidebarWidth}
          />
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 1.25 }}>
          <Typography variant="subtitle2" noWrap sx={{ flex: 1 }}>
            {name}
          </Typography>
          {active && (
            <Chip
              size="small"
              color="primary"
              label={t('settings.components.verge.skin.badges.active')}
            />
          )}
          <Chip
            size="small"
            variant="outlined"
            label={
              skin.builtin
                ? t('settings.components.verge.skin.badges.builtin')
                : t('settings.components.verge.skin.badges.custom')
            }
          />
        </Box>

        <Typography
          variant="caption"
          color="text.secondary"
          sx={{
            display: '-webkit-box',
            mt: 0.5,
            minHeight: 32,
            overflow: 'hidden',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}
        >
          {description}
        </Typography>

        <Box sx={{ display: 'flex', gap: 0.5, mt: 1 }}>
          {colorDots.map((dot) => (
            <Box
              key={dot.id}
              sx={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                backgroundColor: dot.color,
                border: '1px solid',
                borderColor: 'divider',
              }}
            />
          ))}
        </Box>
      </CardActionArea>

      <CardActions sx={{ px: 1, pt: 0, justifyContent: 'space-between' }}>
        <Button
          size="small"
          variant={active ? 'outlined' : 'contained'}
          disabled={active || applying || applyDisabled}
          loading={applying}
          startIcon={
            applying ? undefined : active ? (
              <CheckRounded />
            ) : (
              <PlayArrowRounded />
            )
          }
          onClick={onApply}
        >
          {applying
            ? t('settings.components.verge.skin.actions.applying')
            : active
              ? t('settings.components.verge.skin.actions.applied')
              : t('settings.components.verge.skin.actions.apply')}
        </Button>
        <Box sx={{ display: 'flex' }}>
          <Tooltip
            title={t('settings.components.verge.skin.actions.duplicate')}
          >
            <IconButton
              size="small"
              aria-label={t('settings.components.verge.skin.actions.duplicate')}
              onClick={onDuplicate}
            >
              <ContentCopyRounded fontSize="small" />
            </IconButton>
          </Tooltip>
          {onEdit && (
            <Tooltip title={t('settings.components.verge.skin.actions.edit')}>
              <IconButton
                size="small"
                aria-label={t('settings.components.verge.skin.actions.edit')}
                onClick={onEdit}
              >
                <EditRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title={t('settings.components.verge.skin.actions.export')}>
            <IconButton
              size="small"
              aria-label={t('settings.components.verge.skin.actions.export')}
              onClick={onExport}
            >
              <DownloadRounded fontSize="small" />
            </IconButton>
          </Tooltip>
          {onDelete && (
            <Tooltip title={t('settings.components.verge.skin.actions.delete')}>
              <IconButton
                size="small"
                aria-label={t('settings.components.verge.skin.actions.delete')}
                onClick={onDelete}
              >
                <DeleteRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </CardActions>
    </Card>
  )
}
