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
import dayjs from 'dayjs'
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { useTranslation } from 'react-i18next'

import { useProfiles } from '@/hooks/use-profiles'
import { useSystemState } from '@/hooks/use-system-state'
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

import { useWpText } from './i18n'
import { EmptyState, Icon, Modal, PageHeader } from './primitives'

type Translate = ReturnType<typeof useTranslation>['t']

const profilePointerSensor = PointerSensor.configure({
  activationConstraints: () => undefined,
})

const isYamlPath = (path: string) =>
  path.endsWith('.yaml') || path.endsWith('.yml')

const formatUpdated = (updated: number | null | undefined) => {
  if (!updated) return '--'
  return dayjs(updated * 1000).fromNow()
}

const maskUrl = (url: string | undefined, fallback: string) => {
  if (!url) return fallback
  if (!isValidUrl(url)) return fallback
  try {
    return `https://${new URL(url).host}/\u2022\u2022\u2022`
  } catch {
    return fallback
  }
}

const expiryText = (
  expire: number | null | undefined,
  text: ReturnType<typeof useWpText>,
  t: Translate,
) => {
  if (!expire) return undefined
  const diffMs = expire * 1000 - Date.now()
  if (diffMs <= 0) return text.profileExpired
  if (diffMs < 86_400_000) return text.profileExpireToday
  const days = Math.ceil(diffMs / 86_400_000)
  return days === 1
    ? t('skin.common.profileExpiresInOne')
    : t('skin.common.profileExpiresIn', { n: days })
}

const WpProfileImportBar = memo(
  ({
    onEnhance,
    onPreviewRuntime,
  }: {
    onEnhance: () => Promise<boolean>
    onPreviewRuntime: () => void
  }) => {
    const text = useWpText()
    const [url, setUrl] = useState('')
    const [loading, setLoading] = useState(false)

    const handleImport = async () => {
      if (loading) return
      const submitted = url.trim()
      if (!submitted) return
      if (!isValidUrl(submitted)) {
        showNotice.error(text.profileImportInvalid)
        return
      }
      setLoading(true)
      try {
        if (!(await importSkinProfile(submitted))) return
        setUrl((current) => (current.trim() === submitted ? '' : current))
        await onEnhance()
      } catch (error) {
        showNotice.error(error)
      } finally {
        setLoading(false)
      }
    }

    const handlePaste = async () => {
      try {
        const content = await readText()
        if (content) setUrl(content.trim())
      } catch (error) {
        showNotice.error(error)
      }
    }

    return (
      <div className="import-bar">
        <div className="input-icon-wrap">
          <Icon name="plus" />
          <input
            type="text"
            className="text-input mono"
            value={url}
            placeholder={text.importUrlPlaceholder}
            aria-label={text.importAction}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              void handleImport()
            }}
          />
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void handlePaste()}
        >
          {text.pasteAction}
        </button>
        <button
          type="button"
          className={`btn btn-primary${loading ? ' is-loading' : ''}`}
          disabled={!url.trim() || loading}
          onClick={() => void handleImport()}
        >
          {loading ? text.loading : text.importAction}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onPreviewRuntime}
        >
          <Icon name="file" />
          {text.runtimePreview}
        </button>
      </div>
    )
  },
)

interface WpProfileCardProps {
  item: IProfileItem
  index: number
  isCurrent: boolean
  isProtected: boolean
  isSelected: boolean
  switchPending: boolean
  updating: boolean
  batchMode: boolean
  onSelect: (uid: string) => void
  onEdit: (item: IProfileItem) => void
  onUpdate: (uid: string) => void
  onMenu: (item: IProfileItem, event: ReactMouseEvent<HTMLElement>) => void
  onDelete: (item: IProfileItem) => void
  onToggleSelect: (uid: string) => void
}

const WpProfileCard = ({
  item,
  index,
  isCurrent,
  isProtected,
  isSelected,
  switchPending,
  updating,
  batchMode,
  onSelect,
  onEdit,
  onUpdate,
  onMenu,
  onDelete,
  onToggleSelect,
}: WpProfileCardProps) => {
  const text = useWpText()
  const [element, setElement] = useState<Element | null>(null)
  const handleRef = useRef<HTMLButtonElement | null>(null)
  const { isDragging } = useSortable({
    id: item.uid ?? '',
    index,
    element,
    handle: handleRef,
    disabled: batchMode,
  })

  const uid = item.uid ?? ''
  const { t } = useTranslation()
  const kindLabel = (type: string | null) =>
    type === 'remote' ? text.profileKindRemote : text.profileKindLocal
  const expire = expiryText(item.extra?.expire, text, t)

  return (
    <article
      ref={setElement}
      onContextMenu={(event) => onMenu(item, event)}
      className={`profile-card${isCurrent ? ' is-current' : ''}${isDragging ? ' is-dragging' : ''}${batchMode ? ' is-batch' : ''}${isSelected ? ' is-selected' : ''}`}
      onClick={
        batchMode && !isProtected ? () => onToggleSelect(uid) : undefined
      }
    >
      <div className="profile-card-head">
        {batchMode ? (
          <input
            type="checkbox"
            className="profile-select"
            checked={isSelected}
            disabled={isProtected}
            aria-label={`${text.profileSelect} ${item.name ?? ''}`}
            onClick={(event) => event.stopPropagation()}
            onChange={() => onToggleSelect(uid)}
          />
        ) : (
          <button
            type="button"
            className="profile-drag-handle"
            ref={handleRef}
            aria-label={text.profileDrag}
            title={text.profileDrag}
          >
            <Icon name="grip" />
          </button>
        )}
        <h3 className="profile-card-title">{item.name}</h3>
        <span
          className={
            isCurrent ? 'status-badge status-ok' : 'status-badge status-neutral'
          }
        >
          {isCurrent ? text.profileActiveBadge : kindLabel(item.type)}
        </span>
      </div>
      <p className="profile-card-desc">
        {item.desc || kindLabel(item.type)}
        {item.type === 'remote' ? (
          <span className="text-muted">
            {' · '}
            {expire ?? text.profileNoTraffic}
          </span>
        ) : null}
      </p>
      <div
        className="profile-card-foot"
        onClick={batchMode ? (event) => event.stopPropagation() : undefined}
      >
        <span className="foot-note">{formatUpdated(item.updated)}</span>
        <div className="profile-card-actions">
          {isCurrent ? (
            <span
              className="text-green"
              style={{ fontSize: 12, fontWeight: 500 }}
            >
              {text.profileActiveBadge}
            </span>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={switchPending}
              onClick={() => onSelect(uid)}
            >
              {text.profileUse}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onEdit(item)}
          >
            {text.profileEditing}
          </button>
          {item.type === 'remote' ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={updating}
              onClick={() => onUpdate(uid)}
            >
              {text.profileUpdate}
            </button>
          ) : null}
          <button
            type="button"
            aria-haspopup="menu"
            className="btn btn-ghost btn-sm"
            onClick={(event) => onMenu(item, event)}
          >
            {text.profileMore}
          </button>
          {isProtected || batchMode ? null : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label={text.profileDelete}
              title={text.profileDelete}
              onClick={() => onDelete(item)}
            >
              <Icon name="trash" />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export const Profiles = () => {
  const text = useWpText()
  const { t } = useTranslation()
  const { profiles, current, mutateProfiles, error, isStale } = useProfiles()
  const [updatingAll, setUpdatingAll] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<IProfileItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedProfiles, setSelectedProfiles] = useState<Set<string>>(
    () => new Set(),
  )
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false)
  const [dndRevision, setDndRevision] = useState(0)
  const operations = useProfileOperations()
  const {
    open,
    menu,
    profileSwitch,
    enhance,
    enhanceFailed,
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
  const openRuntime = useCallback(() => open({ kind: 'runtime' }), [open])
  const [logsOpen, setLogsOpen] = useState(false)
  const { runningMode } = useSystemState()
  const displayedUid = profileSwitch?.profile ?? profiles?.current
  const { data: chainLogs = {} } = useQuery({
    queryKey: ['getRuntimeLogs'],
    queryFn: getRuntimeLogs,
  })

  const items = profiles?.items ?? []
  const profileItems = items.filter(
    (item): item is IProfileItem =>
      !!item?.uid && (item.type === 'local' || item.type === 'remote'),
  )
  const activeItem =
    profileItems.find((item) => item.uid === profiles?.current) ?? current
  const activeUid = profiles?.current
  const pendingUid = profileSwitch?.profile
  const isProtectedUid = useCallback(
    (uid: string | undefined) =>
      !!uid && (uid === activeUid || uid === pendingUid),
    [activeUid, pendingUid],
  )
  const selectableUids = useMemo(
    () =>
      profileItems
        .map((item) => item.uid ?? '')
        .filter((uid) => !!uid && !isProtectedUid(uid)),
    [isProtectedUid, profileItems],
  )
  const allSelected =
    selectableUids.length > 0 &&
    selectableUids.every((uid) => selectedProfiles.has(uid))

  useEffect(() => {
    const importFiles = async (paths: string[]) => {
      for (const file of paths) {
        if (!isYamlPath(file)) {
          showNotice.error(text.profileOnlyYaml)
          continue
        }
        const item: Parameters<typeof createProfile>[0] = {
          type: 'local',
          name: file.split(/\/|\\/).pop() ?? 'profile.yaml',
          desc: '',
          url: '',
          option: {
            with_proxy: false,
            self_proxy: false,
          },
        }
        const data = await readTextFile(file)
        await mutate(() => createProfile(item, data), {
          id: 'create-profile',
          errorNotice: false,
          revalidate: [['getProfiles']],
        })
      }
      await enhance()
    }

    const unlisten = getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'drop') {
          void importFiles(event.payload.paths).catch(showNotice.error)
        }
      })
      .catch(console.warn)

    return () => {
      void unlisten.then((cleanup) => cleanup?.()).catch(console.warn)
    }
  }, [enhance, text.profileOnlyYaml])

  const handleUpdateAll = async () => {
    const targets = profileItems
      .filter((item) => item.type === 'remote' && !!item.uid)
      .map((item) => item.uid)
      .filter((uid): uid is string => !!uid)
    if (targets.length === 0) return
    setUpdatingAll(true)
    let failures = 0
    try {
      for (const uid of targets) if (!(await updateOne(uid, false))) failures++
      if (failures > 0) {
        showNotice.error(
          `${text.updateAllPartial} ${failures}/${targets.length}`,
        )
      }
    } finally {
      setUpdatingAll(false)
    }
  }

  const handleSelect = (uid: string | null) => {
    if (!uid) return
    selectProfile(uid, false, profiles?.current)
  }

  const handleDelete = async () => {
    const target = pendingDelete?.uid
    if (!target) return
    if (
      target === profiles?.current ||
      target === getProfileSwitch()?.profile
    ) {
      showNotice.error(text.deleteProfileActive)
      setPendingDelete(null)
      return
    }
    setDeleting(true)
    try {
      await mutate(() => deleteProfile(target, true), {
        id: 'delete-profile',
        errorNotice: false,
      })
      await mutateProfiles()
    } catch (error) {
      showNotice.error(error)
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  const toggleBatchMode = () => {
    setBatchMode((previous) => !previous)
    setSelectedProfiles(new Set())
    setBatchDeleteOpen(false)
  }

  const toggleProfileSelection = useCallback(
    (uid: string) => {
      if (isProtectedUid(uid)) return
      setSelectedProfiles((previous) => {
        const next = new Set(previous)
        if (next.has(uid)) next.delete(uid)
        else next.add(uid)
        return next
      })
    },
    [isProtectedUid],
  )

  const toggleSelectAll = () => {
    setSelectedProfiles(allSelected ? new Set() : new Set(selectableUids))
  }

  const handleDeleteSelected = async () => {
    const targets = [...selectedProfiles]
    if (targets.length === 0) return
    setDeleting(true)
    try {
      const { deleted, failed, skipped } = await deleteBatch(targets)
      const removed = new Set([...deleted, ...skipped])
      setSelectedProfiles(new Set(targets.filter((uid) => !removed.has(uid))))
      if (!failed && skipped.length === 0) {
        setBatchMode(false)
      }
    } finally {
      setDeleting(false)
      setBatchDeleteOpen(false)
    }
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    const { operation, canceled } = event
    const { source, target } = operation
    if (canceled || !target || !isSortable(source)) return

    const { index: newIndex, initialIndex: oldIndex } = source.sortable
    const activeId = profileItems[oldIndex]?.uid
    if (activeId !== source.id) {
      setDndRevision((revision) => revision + 1)
      return
    }
    if (
      newIndex < 0 ||
      newIndex >= profileItems.length ||
      oldIndex === newIndex
    ) {
      return
    }
    const overId = profileItems[newIndex]?.uid
    if (!activeId || !overId || activeId === overId) return

    if (!(await reorder(activeId, overId))) {
      setDndRevision((revision) => revision + 1)
    }
  }

  const activeUsage = activeItem?.extra
  const usageTotal = activeUsage?.total ?? 0
  const usageUsed = (activeUsage?.upload ?? 0) + (activeUsage?.download ?? 0)
  const usagePercent =
    usageTotal > 0
      ? Math.min(Math.round((usageUsed / usageTotal) * 100), 100)
      : 0
  const activeExpire = expiryText(activeUsage?.expire, text, t)

  const headerActions = batchMode ? (
    <>
      <span className="count-text">
        {t('profiles.page.batch.summary.selected')} {selectedProfiles.size}{' '}
        {t('profiles.page.batch.summary.items')}
      </span>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={toggleSelectAll}
      >
        {allSelected
          ? t('profiles.page.batch.actions.deselectAll')
          : t('profiles.page.batch.actions.selectAll')}
      </button>
      <button
        type="button"
        className="btn btn-secondary btn-danger-outline"
        disabled={selectedProfiles.size === 0}
        onClick={() => setBatchDeleteOpen(true)}
      >
        <Icon name="trash" />
        {t('profiles.page.batch.actions.delete')}
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={toggleBatchMode}
      >
        {t('profiles.page.batch.actions.done')}
      </button>
    </>
  ) : (
    <>
      <button
        type="button"
        className={`btn btn-secondary${error || isStale ? ' btn-attention' : ''}${forceRefreshing ? ' is-loading' : ''}`}
        title={
          error || isStale
            ? t('profiles.page.feedback.tooltips.forceRefreshStaleData')
            : text.forceRefresh
        }
        disabled={forceRefreshing}
        aria-busy={forceRefreshing}
        onClick={() => void forceRefresh()}
      >
        <Icon name="refresh" />
        {text.forceRefresh}
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        title={t('profiles.page.batch.title')}
        aria-label={t('profiles.page.batch.title')}
        onClick={toggleBatchMode}
      >
        <Icon name="check" />
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={reactivating || !!profileSwitch}
        onClick={reactivate}
      >
        {text.profileReactivate}
      </button>
      <button
        type="button"
        className={`btn btn-secondary${updatingAll ? ' is-loading' : ''}`}
        style={{ minInlineSize: 116 }}
        disabled={updatingAll}
        aria-busy={updatingAll}
        onClick={() => void handleUpdateAll()}
      >
        <Icon name="refresh" />
        {updatingAll ? text.updating : text.updateAllProfiles}
      </button>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => open({ kind: 'info' })}
      >
        <Icon name="plus" />
        {text.newProfile}
      </button>
    </>
  )

  return (
    <div className="content" style={{ paddingTop: 22, paddingBottom: 22 }}>
      <PageHeader
        title={text.profilesTitle}
        style={{ marginBlockEnd: 16 }}
        subtitle={
          <>
            <span>{text.profilesSubtitle}</span>
            <strong>{activeItem?.name ?? text.profilesSubtitleEmpty}</strong>
          </>
        }
        actions={headerActions}
      />

      <WpProfileImportBar onEnhance={enhance} onPreviewRuntime={openRuntime} />

      {activeItem ? (
        <section className="current-hero" aria-labelledby="wp-current-profile">
          <div style={{ minInlineSize: 0 }}>
            <div className="hero-title-row">
              <h2 className="hero-title" id="wp-current-profile">
                {activeItem.name}
              </h2>
              <span
                className={
                  activeItem.type === 'remote'
                    ? 'tag tag-cyan'
                    : 'tag tag-neutral'
                }
              >
                {activeItem.type === 'remote'
                  ? text.profileKindRemote
                  : text.profileKindLocal}
              </span>
              {runningMode !== 'NotRunning' && !enhanceFailed ? (
                <span className="status-badge status-ok">
                  {text.kernelLoaded}
                </span>
              ) : (
                <span className="status-badge status-warn">
                  {text.kernelNotLoaded}
                </span>
              )}
            </div>
            <div className="hero-url">
              {activeItem.type === 'remote'
                ? maskUrl(activeItem.url, text.localProfileFile)
                : (activeItem.file ?? text.localProfileFile)}
            </div>
            <div className="hero-meta">
              {text.profileUpdatedAtPrefix}
              {formatUpdated(activeItem.updated)}
              {activeExpire ? ` · ${activeExpire}` : ''}
            </div>
          </div>
          <div>
            <div className="usage-label">
              <span>{text.profileUsageLabel}</span>
              <strong>
                {usageTotal > 0
                  ? `${formatBytes(usageUsed)} / ${formatBytes(usageTotal)}`
                  : '--'}
              </strong>
            </div>
            <div className="usage-track">
              <span
                className="usage-fill"
                style={{ width: `${usagePercent}%` }}
              />
            </div>
            {activeItem.type === 'remote' ? (
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ minInlineSize: 84 }}
                  disabled={updatingSet.has(activeItem.uid ?? '')}
                  onClick={() => {
                    if (activeItem.uid) void updateOne(activeItem.uid, true)
                  }}
                >
                  {text.updateNow}
                </button>
              </div>
            ) : null}
          </div>
        </section>
      ) : (
        <section className="current-hero">
          <EmptyState
            icon="layers"
            title={text.profilesEmpty}
            desc={text.profilesEmptyDesc}
            action={
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => open({ kind: 'info' })}
              >
                {text.newProfile}
              </button>
            }
          />
        </section>
      )}

      <div className="section-row-head">
        <h2>{text.allProfiles}</h2>
        <span className="count-text">
          {profileItems.length === 1
            ? t('skin.common.profilesTotalOne')
            : t('skin.common.profilesTotal', { n: profileItems.length })}
        </span>
      </div>
      <DragDropProvider
        key={dndRevision}
        sensors={[profilePointerSensor, KeyboardSensor]}
        onDragEnd={(event) => void handleDragEnd(event)}
      >
        <div className="profile-grid-2">
          {profileItems.map((item, index) => {
            const uid = item.uid ?? ''
            const isCurrent = uid === displayedUid
            const isProtected = isProtectedUid(uid)
            return (
              <WpProfileCard
                key={uid}
                item={item}
                index={index}
                isCurrent={isCurrent}
                isProtected={isProtected}
                isSelected={selectedProfiles.has(uid)}
                switchPending={profileSwitch?.profile === uid}
                updating={updatingSet.has(uid)}
                batchMode={batchMode}
                onSelect={handleSelect}
                onEdit={(target) => open({ kind: 'info', item: target })}
                onUpdate={(targetUid) => void updateOne(targetUid, true)}
                onMenu={menu}
                onDelete={setPendingDelete}
                onToggleSelect={toggleProfileSelection}
              />
            )
          })}
        </div>
      </DragDropProvider>

      <div className="section-row-head" style={{ marginBlockStart: 14 }}>
        <h2>{text.extensionsTitle}</h2>
        <span className="count-text">{text.extensionsNote}</span>
      </div>
      <div className="profile-grid-2">
        {(['Merge', 'Script'] as const).map((id) => (
          <div key={id} className="profile-extension">
            <strong>
              {t(
                id === 'Merge'
                  ? 'profiles.components.more.global.merge'
                  : 'profiles.components.more.global.script',
              )}
            </strong>
            <div className="skin-row">
              <button
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  open({
                    kind: id === 'Merge' ? 'global-merge' : 'global-script',
                  })
                }
              >
                {t('shared.actions.edit')}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  void mutate(() => viewProfile(id), {
                    id: 'view-profile',
                  }).catch(() => {})
                }
              >
                {t('profiles.components.menu.openFile')}
              </button>
              {id === 'Script' && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setLogsOpen(true)}
                >
                  {chainLogs.Script?.some(([level]) => level === 'exception')
                    ? '⚠ '
                    : ''}
                  {t('profiles.modals.logViewer.title')}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <Modal
        open={logsOpen}
        title={t('profiles.modals.logViewer.title')}
        size={740}
        onClose={() => setLogsOpen(false)}
        footer={
          <button
            className="btn btn-secondary"
            onClick={() => setLogsOpen(false)}
          >
            {t('shared.actions.close')}
          </button>
        }
      >
        <pre
          style={{
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            userSelect: 'text',
          }}
        >
          {chainLogs.Script?.map(
            ([level, line]) => '[' + logLevelLabel(level, t) + '] ' + line,
          ).join('\n') || t('shared.statuses.empty')}
        </pre>
      </Modal>
      <SkinProfileActions
        Modal={Modal}
        operations={operations}
        current={profiles?.current}
        onDelete={setPendingDelete}
        onChange={() => void mutateProfiles().catch(showNotice.error)}
        onEnhance={() => void enhance()}
      />
      <Modal
        open={!!pendingDelete}
        title={text.deleteProfileConfirm}
        description={
          <>
            <strong style={{ color: 'var(--text-primary)' }}>
              {pendingDelete?.name ?? '--'}
            </strong>
            {' · '}
            {text.deleteProfileDesc}
          </>
        }
        size={420}
        onClose={() => {
          if (!deleting) setPendingDelete(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={deleting}
              onClick={() => setPendingDelete(null)}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              {text.profileDelete}
            </button>
          </>
        }
      />
      <Modal
        open={batchDeleteOpen}
        title={text.batchDeleteTitle}
        description={
          selectedProfiles.size === 1
            ? t('skin.common.batchDeleteDescOne')
            : t('skin.common.batchDeleteDesc', { n: selectedProfiles.size })
        }
        size={420}
        onClose={() => {
          if (!deleting) setBatchDeleteOpen(false)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={deleting}
              onClick={() => setBatchDeleteOpen(false)}
            >
              {text.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deleting}
              onClick={() => void handleDeleteSelected()}
            >
              {text.batchDeleteConfirm}
            </button>
          </>
        }
      />
    </div>
  )
}
