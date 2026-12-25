import {
  DragDropProvider,
  KeyboardSensor,
  PointerSensor,
  type DragEndEvent,
} from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import { readTextFile } from '@tauri-apps/plugin-fs'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useProfiles } from '@/hooks/use-profiles'
import {
  createProfile,
  deleteProfile,
  getRuntimeLogs,
  viewProfile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { getProfileSwitch, selectProfile } from '@/services/profiles'
import { useQuery } from '@/services/query-client'
import { formatBytes } from '@/skins/shared/format'
import { logLevelLabel } from '@/skins/shared/labels'
import { SkinProfileActions } from '@/skins/shared/skin-profile-actions'
import {
  importSkinProfile,
  useProfileOperations,
} from '@/skins/shared/use-profile-operations'
import { isValidUrl } from '@/utils/network'

import { CsIcon } from './icons'
import { formatRelativeSeconds, profileHost, profileQuota } from './text'
import { CsModal, SurgeTopbar } from './ui'

const profilePointerSensor = PointerSensor.configure({
  activationConstraints: () => undefined,
})

const ProfileCard = memo(
  ({
    item,
    index,
    active,
    updating,
    batchMode,
    selected,
    onToggleSelect,
    onSelect,
    onEditInfo,
    onEditFile,
    onUpdate,
    onDelete,
    onMenu,
    protectedItem,
  }: {
    item: IProfileItem
    index: number
    active: boolean
    updating: boolean
    batchMode: boolean
    selected: boolean
    onToggleSelect: () => void
    onSelect: () => void
    onEditInfo: () => void
    onEditFile: () => void
    onUpdate: () => void
    onDelete: () => void
    onMenu: React.MouseEventHandler<HTMLElement>
    protectedItem: boolean
  }) => {
    const { t } = useTranslation()
    const quota = profileQuota(item)
    const isRemote = item.type === 'remote'
    const host = profileHost(item)
    const updated = formatRelativeSeconds(item.updated)
    const [element, setElement] = useState<Element | null>(null)
    const handleRef = useRef<HTMLButtonElement | null>(null)
    const { isDragging } = useSortable({
      id: item.uid ?? '',
      index,
      element,
      handle: handleRef,
      disabled: batchMode,
    })

    return (
      <div
        ref={setElement}
        onContextMenu={onMenu}
        className={`cs-profile-card${active ? ' cs-active' : ''}${isDragging ? ' cs-dragging' : ''}${batchMode && selected ? ' cs-selected' : ''}`}
      >
        <div className="cs-pc-head">
          <div className="cs-pc-heading">
            {batchMode ? (
              <input
                type="checkbox"
                className="cs-pc-check"
                checked={selected}
                disabled={protectedItem}
                aria-label={t('skin.common.profileSelect')}
                onChange={onToggleSelect}
              />
            ) : (
              <button
                type="button"
                className="cs-drag-handle"
                ref={handleRef}
                aria-label={t('skin.common.profileDrag')}
                title={t('skin.common.profileDrag')}
              >
                <CsIcon name="grip" size={14} />
              </button>
            )}
            <div>
              <div className="cs-pc-title">
                {item.name || t('skin.coolSlate.untitledProfile')}
                <span
                  className={`cs-status-badge ${active ? 'cs-good' : 'cs-neutral'}`}
                >
                  {active
                    ? t('skin.common.active')
                    : isRemote
                      ? t('skin.coolSlate.standby')
                      : t('profiles.modals.profileForm.types.local')}
                </span>
              </div>
              <div className="cs-pc-host">
                {host} ·{' '}
                {isRemote
                  ? t('profiles.modals.profileForm.types.remote')
                  : t('skin.common.localProfileFile')}
              </div>
            </div>
          </div>
          <span className="cs-rule-text">{updated}</span>
        </div>

        {quota ? (
          <div>
            <div className="cs-quota-track">
              <div
                className="cs-quota-fill"
                style={{
                  width: `${quota.percent}%`,
                  background: active ? 'var(--accent)' : 'var(--green)',
                }}
              />
            </div>
            <div className="cs-quota-meta">
              <span>
                {t('skin.coolSlate.used')} {formatBytes(quota.used)} /{' '}
                {formatBytes(quota.total)}
              </span>
              <span>
                {quota.expireDays !== null
                  ? t('skin.common.quotaLeft', {
                      left: formatBytes(quota.total - quota.used),
                      n: quota.expireDays,
                    })
                  : t('skin.coolSlate.noExpiry')}
              </span>
            </div>
          </div>
        ) : (
          <div className="cs-pc-note">
            {isRemote
              ? t('skin.coolSlate.noQuotaDetail')
              : t('skin.coolSlate.localQuotaHint')}
          </div>
        )}

        <div className="cs-pc-actions">
          <div className="cs-pc-action-btns">
            {!active ? (
              <button type="button" className="cs-tiny-btn" onClick={onSelect}>
                {t('skin.common.profileUse')}
              </button>
            ) : null}
            {isRemote ? (
              <button
                type="button"
                className="cs-tiny-btn"
                disabled={updating}
                onClick={onUpdate}
              >
                {updating
                  ? t('skin.common.updating')
                  : t('settings.modals.update.actions.update')}
              </button>
            ) : null}
            <button type="button" className="cs-tiny-btn" onClick={onEditFile}>
              {t('skin.coolSlate.yaml')}
            </button>
            <button type="button" className="cs-tiny-btn" onClick={onEditInfo}>
              {t('skin.coolSlate.info')}
            </button>
            <button
              type="button"
              className="cs-tiny-btn"
              aria-haspopup="menu"
              onClick={onMenu}
            >
              {t('skin.common.profileMore')}
            </button>
            <button
              type="button"
              className="cs-tiny-btn cs-danger"
              disabled={protectedItem}
              onClick={onDelete}
            >
              {t('shared.actions.delete')}
            </button>
          </div>
          <span className="cs-rule-text">
            {isRemote
              ? t('profiles.modals.profileForm.types.remote')
              : t('skin.coolSlate.localYaml')}
          </span>
        </div>
      </div>
    )
  },
)

const CsProfileImportBar = memo(
  ({ onEnhance }: { onEnhance: (failure?: string) => Promise<boolean> }) => {
    const { t } = useTranslation()
    const [url, setUrl] = useState('')
    const [importing, setImporting] = useState(false)

    const onImport = useCallback(async () => {
      const submittedUrl = url.trim()
      if (!submittedUrl || importing) return
      if (!isValidUrl(submittedUrl)) {
        showNotice.error(t('skin.common.profileImportInvalid'))
        return
      }
      setImporting(true)
      try {
        if (!(await importSkinProfile(submittedUrl))) return
        setUrl((currentValue) =>
          currentValue.trim() === submittedUrl ? '' : currentValue,
        )
        await onEnhance(t('skin.coolSlate.profileImportedFailed'))
      } catch (error) {
        showNotice.error(error)
      } finally {
        setImporting(false)
      }
    }, [importing, onEnhance, t, url])

    const onPaste = useCallback(async () => {
      try {
        const clipboard = await readText()
        if (clipboard) setUrl(clipboard.trim())
      } catch (error) {
        showNotice.error(error)
      }
    }, [])

    return (
      <div className="cs-panel">
        <div className="cs-import-bar">
          <input
            className="cs-import-input"
            type="text"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
                return
              }
              event.preventDefault()
              void onImport()
            }}
            placeholder={t('skin.coolSlate.importPlaceholder')}
          />
          <button
            type="button"
            className="cs-ghost-btn"
            onClick={() => {
              void onPaste()
            }}
          >
            {t('profiles.page.importForm.actions.paste')}
          </button>
          <button
            type="button"
            className="cs-primary-btn"
            disabled={!url.trim() || importing}
            onClick={() => {
              void onImport()
            }}
          >
            {t('profiles.page.actions.import')}
          </button>
        </div>
      </div>
    )
  },
)

export const Profiles = () => {
  const { t } = useTranslation()
  const operations = useProfileOperations()
  const {
    open,
    menu,
    profileSwitch,
    enhance: onEnhance,
    reactivate,
    reactivating,
    updatingIds,
    updateOne,
    forceRefresh,
    forceRefreshing,
    reorder,
    deleteBatch,
  } = operations
  const updatingSet = useMemo(() => new Set(updatingIds), [updatingIds])
  const [pendingDelete, setPendingDelete] = useState<IProfileItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updatingAll, setUpdatingAll] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const [batchDeleting, setBatchDeleting] = useState(false)
  const [logsOpen, setLogsOpen] = useState(false)
  const [dndRevision, setDndRevision] = useState(0)

  const batchInFlightRef = useRef(false)
  const deleteInFlightRef = useRef(false)

  const { profiles, current, mutateProfiles, error, isStale } = useProfiles()
  const { data: runtimeLogs = {} } = useQuery({
    queryKey: ['getRuntimeLogs'],
    queryFn: getRuntimeLogs,
  })

  const items = (profiles?.items ?? []).filter(
    (item) => item?.type === 'local' || item?.type === 'remote',
  )
  const currentUid = profiles?.current
  const pendingSwitchUid = profileSwitch?.profile
  const selectableItems = items.filter(
    (item) =>
      item.uid && item.uid !== currentUid && item.uid !== pendingSwitchUid,
  )
  const allSelectableSelected =
    selectableItems.length > 0 &&
    selectableItems.every((item) => selectedIds.has(item.uid ?? ''))
  const profileLogs = runtimeLogs
  const scriptFailed = (profileLogs.Script ?? []).some(
    ([level]) => level === 'exception',
  )
  const staleData = Boolean(error || isStale)

  const toggleProfileSelection = useCallback((uid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(uid)) next.delete(uid)
      else next.add(uid)
      return next
    })
  }, [])

  const toggleBatchMode = useCallback(() => {
    setBatchMode((prev) => !prev)
    setSelectedIds(new Set())
  }, [])

  const handleProfileDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { operation, canceled } = event
      const { source, target } = operation
      if (canceled || !target || !isSortable(source)) return

      const { index: newIndex, initialIndex: oldIndex } = source.sortable
      const activeId = items[oldIndex]?.uid
      if (activeId !== source.id) {
        setDndRevision((revision) => revision + 1)
        return
      }
      if (newIndex < 0 || newIndex >= items.length || oldIndex === newIndex) {
        return
      }
      const overId = items[newIndex]?.uid
      if (!activeId || !overId || activeId === overId) return
      if (!(await reorder(activeId, overId))) {
        setDndRevision((revision) => revision + 1)
      }
    },
    [items, reorder],
  )

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const allSelected =
        selectableItems.length > 0 &&
        selectableItems.every((item) => prev.has(item.uid ?? ''))
      if (allSelected) return new Set()
      return new Set(
        selectableItems
          .map((item) => item.uid ?? '')
          .filter((uid) => uid !== ''),
      )
    })
  }, [selectableItems])

  const confirmBatchDeleteAction = useCallback(async () => {
    if (batchDeleting) return
    setBatchDeleting(true)
    try {
      const result = await deleteBatch([...selectedIds])
      const removed = new Set([...result.deleted, ...result.skipped])
      if (!result.failed && result.skipped.length === 0) {
        setSelectedIds(new Set())
        setBatchMode(false)
      } else {
        setSelectedIds(
          (prev) => new Set([...prev].filter((uid) => !removed.has(uid))),
        )
      }
      setConfirmBatchDelete(false)
    } finally {
      setBatchDeleting(false)
    }
  }, [batchDeleting, deleteBatch, selectedIds])

  useEffect(() => {
    const importFiles = async (paths: string[]) => {
      let succeeded = 0
      let failed = 0
      for (const file of paths) {
        const name = file.split(/\/|\\/).pop() ?? t('skin.common.newProfile')
        if (!file.endsWith('.yaml') && !file.endsWith('.yml')) {
          failed += 1
          showNotice.warning(t('skin.common.onlyYamlImport', { name }))
          continue
        }
        try {
          const item = {
            type: 'local',
            name,
            desc: '',
            url: '',
            option: { with_proxy: false, self_proxy: false },
          } as IProfileItem
          const data = await readTextFile(file)
          const result = await mutate(() => createProfile(item, data), {
            id: 'create-profile',
            errorNotice: false,
          })
          if (result.ok) {
            succeeded += 1
          } else {
            failed += 1
          }
        } catch (error) {
          failed += 1
          showNotice.error(error)
        }
      }
      await mutateProfiles()
      if (failed > 0 || succeeded === 0) {
        showNotice.warning(
          t('skin.common.importFinished', { succeeded, failed }),
        )
      }
      if (succeeded > 0) {
        await onEnhance(t('skin.coolSlate.filesImportedFailed'))
      }
    }

    const unlisten = getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'drop') {
          void importFiles(event.payload.paths).catch((error: unknown) => {
            showNotice.error(error)
          })
        }
      })
      .catch(console.warn)

    return () => {
      void unlisten.then((cleanup) => cleanup?.()).catch(console.warn)
    }
  }, [mutateProfiles, onEnhance, t])

  const onUpdateAll = useCallback(async () => {
    if (batchInFlightRef.current) return
    const targets = items
      .filter((item) => item.type === 'remote' && item.uid)
      .map((item) => String(item.uid))
    if (targets.length === 0) {
      showNotice.info(t('skin.coolSlate.noRemoteProfiles'))
      return
    }
    batchInFlightRef.current = true
    setUpdatingAll(true)
    let succeeded = 0
    let failed = 0
    try {
      for (const uid of targets) {
        if (await updateOne(uid, false)) succeeded += 1
        else failed += 1
      }
      if (failed === 0) {
        showNotice.success(
          t('skin.common.updatedProfiles', { n: succeeded }),
          2500,
        )
      } else if (succeeded > 0) {
        showNotice.warning(
          t('skin.common.partialUpdateFailure', { succeeded, failed }),
        )
      } else {
        showNotice.error(t('skin.common.allUpdatesFailed', { n: failed }))
      }
    } finally {
      batchInFlightRef.current = false
      setUpdatingAll(false)
    }
  }, [items, t, updateOne])

  const confirmDelete = useCallback(async () => {
    const uid = pendingDelete?.uid
    if (!uid || deleteInFlightRef.current) return
    if (uid === profiles?.current || uid === getProfileSwitch()?.profile) {
      showNotice.warning(t('skin.common.deleteProfileActive'))
      setPendingDelete(null)
      return
    }
    deleteInFlightRef.current = true
    setDeleting(true)
    try {
      await mutate(() => deleteProfile(uid, true), {
        id: 'delete-profile',
        errorNotice: false,
      })
      await mutateProfiles()
      setPendingDelete(null)
    } catch (error) {
      showNotice.error(error)
    } finally {
      deleteInFlightRef.current = false
      setDeleting(false)
    }
  }, [mutateProfiles, pendingDelete?.uid, profiles, t])

  return (
    <>
      <SurgeTopbar
        title={t('skin.nav.profiles')}
        meta={
          batchMode
            ? `${t('profiles.page.batch.summary.selected')} ${selectedIds.size} ${t('profiles.page.batch.summary.items')}`
            : t('skin.common.profilesSummary', { n: items.length })
        }
      >
        {batchMode ? (
          <>
            <span className="cs-panel-meta cs-mono">
              {t('profiles.page.batch.summary.selected')} {selectedIds.size}{' '}
              {t('profiles.page.batch.summary.items')}
            </span>
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={selectableItems.length === 0}
              onClick={toggleSelectAll}
            >
              {allSelectableSelected
                ? t('profiles.page.batch.actions.deselectAll')
                : t('profiles.page.batch.actions.selectAll')}
            </button>
            <button
              type="button"
              className="cs-ghost-btn cs-danger"
              disabled={selectedIds.size === 0}
              onClick={() => setConfirmBatchDelete(true)}
            >
              <CsIcon name="trash" size={13} strokeWidth={1.9} />
              {t('profiles.page.batch.actions.delete')}
            </button>
            <button
              type="button"
              className="cs-ghost-btn cs-active"
              onClick={toggleBatchMode}
            >
              {t('profiles.page.batch.actions.done')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="cs-ghost-btn cs-icon-only"
              title={t('profiles.page.batch.title')}
              aria-label={t('profiles.page.batch.title')}
              onClick={toggleBatchMode}
            >
              <CsIcon name="columns" size={13} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              className="cs-ghost-btn"
              title={t('skin.coolSlate.openCreateHint')}
              onClick={() => open({ kind: 'info' })}
            >
              {t('skin.coolSlate.newLocalProfile')}
            </button>
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={reactivating || !!profileSwitch}
              onClick={reactivate}
            >
              {t('skin.common.profileReactivate')}
            </button>
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={updatingAll}
              onClick={() => {
                void onUpdateAll()
              }}
            >
              <CsIcon name="refresh" size={13} strokeWidth={1.9} />
              {updatingAll
                ? t('skin.common.updating')
                : t('proxies.page.provider.actions.updateAll')}
            </button>
          </>
        )}
        <button
          type="button"
          className={`cs-ghost-btn${staleData ? ' cs-active' : ''}`}
          title={t('profiles.page.feedback.tooltips.forceRefreshStaleData')}
          disabled={forceRefreshing}
          onClick={() => {
            void forceRefresh()
          }}
        >
          <CsIcon name="refresh" size={13} strokeWidth={1.9} />
          {forceRefreshing
            ? t('skin.coolSlate.refreshing')
            : t('skin.common.forceRefresh')}
        </button>
      </SurgeTopbar>

      <div className="cs-workspace">
        <CsProfileImportBar onEnhance={onEnhance} />

        <DragDropProvider
          key={dndRevision}
          sensors={[profilePointerSensor, KeyboardSensor]}
          onDragEnd={handleProfileDragEnd}
        >
          <div className="cs-profiles-grid">
            {items.map((item, index) => {
              const uid = item.uid ?? ''
              return (
                <ProfileCard
                  key={item.uid ?? item.name}
                  item={item}
                  index={index}
                  active={current?.uid === item.uid}
                  updating={updatingSet.has(uid)}
                  batchMode={batchMode}
                  selected={selectedIds.has(uid)}
                  onToggleSelect={() => toggleProfileSelection(uid)}
                  onSelect={() => {
                    if (item.uid) selectProfile(item.uid, false, current?.uid)
                  }}
                  onEditInfo={() => open({ kind: 'info', item })}
                  onEditFile={() => open({ kind: 'profile', item })}
                  onUpdate={() => {
                    if (item.uid) void updateOne(item.uid, true)
                  }}
                  onDelete={() => setPendingDelete(item)}
                  onMenu={(e) => menu(item, e)}
                  protectedItem={
                    item.uid === profiles?.current ||
                    item.uid === profileSwitch?.profile
                  }
                />
              )
            })}
            <button
              type="button"
              className="cs-drop-card"
              onClick={() => open({ kind: 'info' })}
            >
              <CsIcon name="cloudUp" size={22} strokeWidth={1.6} />
              <span className="cs-drop-title">
                {t('skin.coolSlate.dropProfileHint')}
              </span>
              <span className="cs-drop-sub">
                {t('skin.coolSlate.createLocalDraftHint')}
              </span>
            </button>
          </div>
        </DragDropProvider>

        <div className="cs-panel">
          <div className="cs-panel-header cs-bordered">
            <span className="cs-panel-title">
              {t('skin.coolSlate.globalExtensions')}
            </span>
            <span className="cs-panel-meta">
              {t('skin.coolSlate.globalMergeNote')}
            </span>
          </div>
          <div>
            <div className="cs-inset-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="cs-ext-icon">
                  <CsIcon name="file" />
                </span>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {t('skin.coolSlate.globalMerge')}
                  </div>
                  <div className="cs-set-desc">
                    {t('skin.coolSlate.globalMergeHelp')}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="cs-status-badge cs-good">
                  {t('skin.common.active')}
                </span>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => open({ kind: 'global-merge' })}
                >
                  {t('shared.actions.edit')}
                </button>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => {
                    void mutate(() => viewProfile('Merge'), {
                      id: 'view-profile',
                      errorNotice: false,
                    }).catch(showNotice.error)
                  }}
                >
                  <CsIcon name="file" size={13} strokeWidth={1.9} />
                  {t('profiles.components.menu.openFile')}
                </button>
              </div>
            </div>

            <div className="cs-inset-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="cs-ext-icon">
                  <CsIcon name="code" />
                </span>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {t('skin.coolSlate.globalScript')}
                  </div>
                  <div className="cs-set-desc">
                    {t('skin.coolSlate.globalScriptHelp')}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  className={`cs-status-badge ${scriptFailed ? 'cs-bad' : 'cs-good'}`}
                >
                  {scriptFailed
                    ? t('skin.coolSlate.scriptFailed')
                    : t('skin.coolSlate.healthy')}
                </span>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => open({ kind: 'global-script' })}
                >
                  {t('skin.coolSlate.editScript')}
                </button>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => {
                    void mutate(() => viewProfile('Script'), {
                      id: 'view-profile',
                      errorNotice: false,
                    }).catch(showNotice.error)
                  }}
                >
                  <CsIcon name="file" size={13} strokeWidth={1.9} />
                  {t('profiles.components.menu.openFile')}
                </button>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => setLogsOpen(true)}
                >
                  <CsIcon name="terminal" size={13} strokeWidth={1.9} />
                  {t('profiles.modals.logViewer.title')}
                </button>
              </div>
            </div>

            <div className="cs-inset-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="cs-ext-icon">
                  <CsIcon name="eye" />
                </span>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {t('skin.coolSlate.runtimeYaml')}
                  </div>
                  <div className="cs-set-desc">
                    {t('skin.coolSlate.runtimeYamlHelp')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="cs-ghost-btn"
                onClick={() => open({ kind: 'runtime' })}
              >
                {t('skin.coolSlate.preview')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <SkinProfileActions
        Modal={CsModal}
        operations={operations}
        current={profiles?.current}
        onDelete={setPendingDelete}
        onChange={() => void mutateProfiles().catch(showNotice.error)}
        onEnhance={() => void onEnhance(t('skin.coolSlate.scriptSavedFailed'))}
      />
      <CsModal
        open={!!pendingDelete}
        title={t('skin.coolSlate.deleteProfile')}
        onClose={() => {
          if (!deleting) setPendingDelete(null)
        }}
        footer={
          <>
            <button
              className="cs-ghost-btn"
              disabled={deleting}
              onClick={() => setPendingDelete(null)}
            >
              {t('shared.actions.cancel')}
            </button>
            <button
              className="cs-tiny-btn cs-danger"
              disabled={deleting}
              onClick={confirmDelete}
            >
              {t('shared.actions.delete')}
            </button>
          </>
        }
      >
        <p>
          {t('skin.common.deleteProfileConfirm', {
            name: pendingDelete?.name ?? '',
          })}
        </p>
      </CsModal>
      <CsModal
        open={confirmBatchDelete}
        title={t('profiles.page.batch.actions.delete')}
        onClose={() => {
          if (!batchDeleting) setConfirmBatchDelete(false)
        }}
        footer={
          <>
            <button
              type="button"
              className="cs-ghost-btn"
              disabled={batchDeleting}
              onClick={() => setConfirmBatchDelete(false)}
            >
              {t('shared.actions.cancel')}
            </button>
            <button
              type="button"
              className="cs-tiny-btn cs-danger"
              disabled={batchDeleting}
              onClick={() => {
                void confirmBatchDeleteAction()
              }}
            >
              {t('shared.actions.delete')}
            </button>
          </>
        }
      >
        <p>{t('skin.common.batchDeleteTitle', { n: selectedIds.size })}</p>
      </CsModal>
      <CsModal
        open={logsOpen}
        size={700}
        title={t('profiles.modals.logViewer.title')}
        onClose={() => setLogsOpen(false)}
        footer={
          <button
            type="button"
            className="cs-ghost-btn"
            onClick={() => setLogsOpen(false)}
          >
            {t('shared.actions.close')}
          </button>
        }
      >
        <pre className="cs-log-pre">
          {profileLogs.Script?.map(
            ([level, line]) => `[${logLevelLabel(level, t)}] ${line}`,
          ).join('\n') || t('shared.statuses.empty')}
        </pre>
      </CsModal>
    </>
  )
}
