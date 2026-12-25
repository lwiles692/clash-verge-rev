import { AddRounded, FileUploadRounded } from '@mui/icons-material'
import { Box, Button, CircularProgress, Stack, Typography } from '@mui/material'
import {
  open as openDialog,
  save as saveDialog,
} from '@tauri-apps/plugin-dialog'
import { useLockFn } from 'ahooks'
import { type Ref, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BaseDialog, DialogRef } from '@/components/base'
import { useSettingDialog } from '@/components/setting/settings-search-context'
import {
  createDuplicateSkinDraft,
  resolveSkinUiPreset,
} from '@/features/skin/theme-resolver'
import { useSkins } from '@/hooks/use-skins'
import { showNotice } from '@/services/notice-service'
import type { SkinPackage } from '@/services/skin'
import { preloadSkinBundle } from '@/skins/registry'

import { SkinEditorDialog } from './skin-editor-dialog'
import { SkinPreviewCard } from './skin-preview-card'

const SKIN_FILE_FILTERS = [{ name: 'Skin JSON', extensions: ['json'] }]

interface EditorSession {
  sessionId: number
  skin: SkinPackage
  mode: 'create' | 'edit'
}

export function SkinCenterDialog({ ref }: { ref?: Ref<DialogRef> }) {
  const { t } = useTranslation()
  const {
    skins,
    activeSkinId,
    activeSkin,
    isLoading,
    error,
    applySkin,
    saveCustomSkin,
    deleteCustomSkin,
    importSkinFile,
    exportSkinFile,
    refreshSkins,
  } = useSkins()

  const [open, setOpen] = useState(false)
  const [editorSession, setEditorSession] = useState<EditorSession | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SkinPackage | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [applyingId, setApplyingId] = useState<string | null>(null)
  const editorSessionIdRef = useRef(0)

  useSettingDialog(ref, 'skin-center', open, () => ({
    open: () => setOpen(true),
    close: () => setOpen(false),
  }))

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      void preloadSkinBundle('warm-paper').catch(() => {})
      void preloadSkinBundle('cool-slate').catch(() => {})
    }, 60)
    return () => window.clearTimeout(timer)
  }, [open])

  const allIds = skins.map((skin) => skin.id)
  const builtinSkins = skins.filter((skin) => skin.builtin)
  const customSkins = skins.filter((skin) => !skin.builtin)

  const openEditor = (skin: SkinPackage, mode: 'create' | 'edit') => {
    editorSessionIdRef.current += 1
    setEditorSession({
      sessionId: editorSessionIdRef.current,
      skin,
      mode,
    })
  }

  const closeEditor = (sessionId: number) => {
    if (editorSessionIdRef.current !== sessionId) return
    setEditorSession(null)
  }

  const handleApply = async (skin: SkinPackage) => {
    if (skin.id === activeSkinId || applyingId !== null) return
    setApplyingId(skin.id)
    try {
      const targetPreset = resolveSkinUiPreset(skin)
      await Promise.all([
        applySkin(skin.id),
        targetPreset !== 'classic'
          ? preloadSkinBundle(targetPreset).catch(() => {})
          : Promise.resolve(),
      ])
      showNotice.success('settings.components.verge.skin.notifications.applied')
    } catch (err) {
      showNotice.error(err)
    } finally {
      setApplyingId(null)
    }
  }

  const handleNew = () => {
    openEditor(createDuplicateSkinDraft(activeSkin, allIds), 'create')
  }

  const handleSaveSkin = async (skin: SkinPackage, allowOverwrite: boolean) => {
    await saveCustomSkin(skin, allowOverwrite)
  }

  const handleImport = useLockFn(async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        directory: false,
        filters: SKIN_FILE_FILTERS,
      })
      if (typeof selected !== 'string') return
      await importSkinFile(selected)
      showNotice.success(
        'settings.components.verge.skin.notifications.imported',
      )
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleExport = useLockFn(async (skin: SkinPackage) => {
    try {
      const targetPath = await saveDialog({
        defaultPath: `${skin.id}.skin.json`,
        filters: SKIN_FILE_FILTERS,
      })
      if (!targetPath) return
      await exportSkinFile(skin.id, targetPath)
      showNotice.success(
        'settings.components.verge.skin.notifications.exported',
      )
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleConfirmDelete = useLockFn(async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await deleteCustomSkin(pendingDelete.id)
      setPendingDelete(null)
      showNotice.success('settings.components.verge.skin.notifications.deleted')
    } catch (err) {
      showNotice.error(err)
    } finally {
      setDeleting(false)
    }
  })

  const renderCard = (skin: SkinPackage) => (
    <SkinPreviewCard
      key={skin.id}
      skin={skin}
      active={skin.id === activeSkinId}
      applying={applyingId === skin.id}
      applyDisabled={applyingId !== null}
      onApply={() => handleApply(skin)}
      onDuplicate={() =>
        openEditor(createDuplicateSkinDraft(skin, allIds), 'create')
      }
      onEdit={skin.builtin ? undefined : () => openEditor(skin, 'edit')}
      onExport={() => handleExport(skin)}
      onDelete={skin.builtin ? undefined : () => setPendingDelete(skin)}
    />
  )

  return (
    <>
      <BaseDialog
        open={open}
        title={t('settings.components.verge.skin.title')}
        cancelBtn={t('shared.actions.close')}
        disableOk
        maxWidth="md"
        contentSx={{
          width: 'min(720px, 90vw)',
          maxWidth: '100%',
          maxHeight: '72vh',
          pb: 2,
          boxSizing: 'border-box',
        }}
        onClose={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      >
        <Box
          data-settings-dialog="skin-center"
          data-setting-target="settings.components.verge.skin.title"
          tabIndex={-1}
          sx={{ pt: 1 }}
        >
          <Stack spacing={2}>
            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant="contained"
                startIcon={<AddRounded />}
                onClick={handleNew}
              >
                {t('settings.components.verge.skin.actions.new')}
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<FileUploadRounded />}
                onClick={handleImport}
              >
                {t('settings.components.verge.skin.actions.import')}
              </Button>
            </Stack>

            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ overflowWrap: 'anywhere' }}
            >
              {t('settings.components.verge.skin.hints.themeBase')}
            </Typography>

            {isLoading ? (
              <Box
                sx={{
                  py: 4,
                  display: 'flex',
                  justifyContent: 'center',
                }}
              >
                <CircularProgress size={24} />
              </Box>
            ) : error ? (
              <Stack spacing={1} sx={{ alignItems: 'center', py: 4 }}>
                <Typography variant="body2" color="error">
                  {t('settings.components.verge.skin.errors.loadFailed')}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => refreshSkins()}
                >
                  {t('settings.components.verge.skin.actions.retry')}
                </Button>
              </Stack>
            ) : (
              <>
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    {t('settings.components.verge.skin.sections.builtin')}
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns:
                        'repeat(auto-fill, minmax(210px, 1fr))',
                      gap: 1.5,
                    }}
                  >
                    {builtinSkins.map(renderCard)}
                  </Box>
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    {t('settings.components.verge.skin.sections.custom')}
                  </Typography>
                  {customSkins.length > 0 ? (
                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns:
                          'repeat(auto-fill, minmax(210px, 1fr))',
                        gap: 1.5,
                      }}
                    >
                      {customSkins.map(renderCard)}
                    </Box>
                  ) : (
                    <Box
                      sx={{
                        py: 3,
                        px: 2,
                        textAlign: 'center',
                        border: '1px dashed',
                        borderColor: 'divider',
                        borderRadius: 2,
                      }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {t('settings.components.verge.skin.empty.custom')}
                      </Typography>
                    </Box>
                  )}
                </Box>
              </>
            )}
          </Stack>
        </Box>
      </BaseDialog>

      <BaseDialog
        open={pendingDelete !== null}
        title={t('settings.components.verge.skin.confirmDelete.title')}
        okBtn={t('shared.actions.confirm')}
        cancelBtn={t('shared.actions.cancel')}
        contentSx={{ width: { xs: 320, sm: 420 } }}
        loading={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null)
        }}
        onClose={() => {
          if (!deleting) setPendingDelete(null)
        }}
        onOk={handleConfirmDelete}
      >
        <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
          {pendingDelete &&
            (pendingDelete.id === activeSkinId
              ? t(
                  'settings.components.verge.skin.confirmDelete.activeMessage',
                  {
                    name: pendingDelete.name,
                  },
                )
              : t('settings.components.verge.skin.confirmDelete.message', {
                  name: pendingDelete.name,
                }))}
        </Typography>
      </BaseDialog>

      {editorSession && (
        <SkinEditorDialog
          key={editorSession.sessionId}
          open
          sessionId={editorSession.sessionId}
          mode={editorSession.mode}
          initialSkin={editorSession.skin}
          existingIds={allIds}
          onSave={handleSaveSkin}
          onClose={closeEditor}
        />
      )}
    </>
  )
}
