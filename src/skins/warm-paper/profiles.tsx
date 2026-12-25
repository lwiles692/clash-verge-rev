import { getCurrentWindow } from '@tauri-apps/api/window'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import { readTextFile } from '@tauri-apps/plugin-fs'
import dayjs from 'dayjs'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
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
import { LOG_LEVEL_ZH } from '@/skins/shared/labels'
import { SkinProfileActions } from '@/skins/shared/skin-profile-actions'
import {
  importSkinProfile,
  useProfileOperations,
} from '@/skins/shared/use-profile-operations'
import { isValidUrl } from '@/utils/network'

import { useWpIsZh, useWpText } from './i18n'
import { EmptyState, Icon, Modal, PageHeader } from './primitives'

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
) => {
  if (!expire) return undefined
  const diffMs = expire * 1000 - Date.now()
  if (diffMs <= 0) return text.profileExpired
  if (diffMs < 86_400_000) return text.profileExpireToday
  const days = Math.ceil(diffMs / 86_400_000)
  return `${text.profileExpiresInPrefix}${days}${text.profileExpiresInSuffix}`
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

export const Profiles = () => {
  const text = useWpText()
  const zh = useWpIsZh()
  const { profiles, current, mutateProfiles } = useProfiles()
  const [updatingAll, setUpdatingAll] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<IProfileItem | null>(null)
  const [deleting, setDeleting] = useState(false)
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
  } = operations
  const updatingSet = useMemo(() => new Set(updatingIds), [updatingIds])
  const openRuntime = useCallback(() => open({ kind: 'runtime' }), [open])
  const { t } = useTranslation()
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
      await mutate(() => deleteProfile(target), {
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

  const kindLabel = (type: string | null) =>
    type === 'remote' ? text.profileKindRemote : text.profileKindLocal

  const activeUsage = activeItem?.extra
  const usageTotal = activeUsage?.total ?? 0
  const usageUsed = (activeUsage?.upload ?? 0) + (activeUsage?.download ?? 0)
  const usagePercent =
    usageTotal > 0
      ? Math.min(Math.round((usageUsed / usageTotal) * 100), 100)
      : 0
  const activeExpire = expiryText(activeUsage?.expire, text)

  const headerActions = (
    <>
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
                {kindLabel(activeItem.type)}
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
          {text.profilesTotalPrefix}
          {profileItems.length}
          {text.profilesTotalSuffix}
        </span>
      </div>
      <div className="profile-grid-2">
        {profileItems.map((item) => {
          const isCurrent = item.uid === displayedUid
          const isProtected =
            item.uid === profiles?.current ||
            item.uid === profileSwitch?.profile
          const expire = expiryText(item.extra?.expire, text)
          return (
            <article
              onContextMenu={(e) => menu(item, e)}
              key={item.uid}
              className={`profile-card${isCurrent ? ' is-current' : ''}`}
            >
              <div className="profile-card-head">
                <h3 className="profile-card-title">{item.name}</h3>
                <span
                  className={
                    isCurrent
                      ? 'status-badge status-ok'
                      : 'status-badge status-neutral'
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
              <div className="profile-card-foot">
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
                      disabled={profileSwitch?.profile === item.uid}
                      onClick={() => handleSelect(item.uid)}
                    >
                      {text.profileUse}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => open({ kind: 'info', item })}
                  >
                    {text.profileEditing}
                  </button>
                  {item.type === 'remote' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={updatingSet.has(item.uid ?? '')}
                      onClick={() => {
                        if (item.uid) void updateOne(item.uid, true)
                      }}
                    >
                      {text.profileUpdate}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-haspopup="menu"
                    className="btn btn-ghost btn-sm"
                    onClick={(e) => menu(item, e)}
                  >
                    {text.profileMore}
                  </button>
                  {isProtected ? null : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={text.profileDelete}
                      title={text.profileDelete}
                      onClick={() => setPendingDelete(item)}
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>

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
            ([level, line]) =>
              '[' +
              (zh ? (LOG_LEVEL_ZH[level.toLowerCase()] ?? level) : level) +
              '] ' +
              line,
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
    </div>
  )
}
