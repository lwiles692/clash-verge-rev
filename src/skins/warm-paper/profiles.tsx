import { getCurrentWindow } from '@tauri-apps/api/window'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import { readTextFile } from '@tauri-apps/plugin-fs'
import dayjs from 'dayjs'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from 'react'

import type { DialogRef } from '@/components/base'
import { ProfileMore } from '@/components/profile/profile-more'
import {
  ProfileViewer,
  type ProfileViewerRef,
} from '@/components/profile/profile-viewer'
import { ConfigViewer } from '@/components/setting/mods/config-viewer'
import { useProfiles } from '@/hooks/use-profiles'
import { useSystemState } from '@/hooks/use-system-state'
import {
  createProfile,
  deleteProfile,
  enhanceProfiles,
  getRuntimeLogs,
  updateProfile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import {
  getProfileSwitch,
  selectProfile,
  subscribeProfileSwitch,
} from '@/services/profiles'
import { revalidateQuery, useQuery } from '@/services/query-client'
import { formatBytes } from '@/skins/shared/format'
import { importProfileWithRetry } from '@/skins/shared/import-profile'
import { SkinProfileActions } from '@/skins/shared/skin-profile-actions'
import { isValidUrl } from '@/utils/network'

import { useWpText } from './i18n'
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

export const Profiles = () => {
  const text = useWpText()
  const { profiles, current, mutateProfiles } = useProfiles()
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [updatingAll, setUpdatingAll] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<IProfileItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [enhanceFailed, setEnhanceFailed] = useState(false)
  const { runningMode } = useSystemState()
  const profileSwitch = useSyncExternalStore(
    subscribeProfileSwitch,
    getProfileSwitch,
  )
  const displayedUid = profileSwitch?.profile ?? profiles?.current
  const viewerRef = useRef<ProfileViewerRef>(null)
  const configRef = useRef<DialogRef>(null)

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

  const enhance = useCallback(async () => {
    try {
      const result = await mutate(() => enhanceProfiles(), {
        id: 'enhance-profiles',
        errorNotice: false,
      })
      if (!result.ok || result.value !== true) {
        setEnhanceFailed(true)
        showNotice.error(text.enhanceFailed)
        return false
      }
      setEnhanceFailed(false)
      void revalidateQuery(['getRuntimeLogs']).catch(() => {})
      return true
    } catch (error) {
      setEnhanceFailed(true)
      showNotice.error(error)
      return false
    }
  }, [text.enhanceFailed])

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
      await enhance().catch(console.error)
      await mutateProfiles()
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
  }, [enhance, mutateProfiles, text.profileOnlyYaml])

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
      await mutate(() => importProfileWithRetry(submitted), {
        id: 'import-profile',
        errorNotice: false,
      })
      setUrl((current) => (current.trim() === submitted ? '' : current))
      await enhance().catch(console.error)
      await mutateProfiles()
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

  const handleUpdate = async (uid: string | null) => {
    if (!uid) return
    try {
      await mutate(() => updateProfile(uid), {
        id: `update-profile:${uid}`,
        errorNotice: false,
      })
      await mutateProfiles()
    } catch (error) {
      showNotice.error(error)
    }
  }

  const handleUpdateAll = async () => {
    const targets = profileItems
      .filter((item) => item.type === 'remote' && !!item.uid)
      .map((item) => item.uid)
      .filter((uid): uid is string => !!uid)
    if (targets.length === 0) return
    setUpdatingAll(true)
    const failures: unknown[] = []
    try {
      for (const uid of targets) {
        try {
          await mutate(() => updateProfile(uid), {
            id: `update-profile:${uid}`,
            errorNotice: false,
          })
        } catch (error) {
          failures.push(error)
        }
      }
      if (failures.length > 0) {
        showNotice.error(
          `${text.updateAllPartial} ${failures.length}/${targets.length}`,
        )
      }
    } finally {
      await mutateProfiles().catch(console.error)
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
    if (target === profiles?.current || target === profileSwitch?.profile) {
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
        onClick={() => void enhance()}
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
        onClick={() => viewerRef.current?.create()}
      >
        <Icon name="plus" />
        {text.newProfile}
      </button>
    </>
  )

  const mergeSave: ComponentProps<typeof ProfileMore>['onSave'] = (
    prev,
    curr,
  ) => {
    if (prev !== curr) void enhance()
  }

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
          onClick={() => configRef.current?.open()}
        >
          <Icon name="file" />
          {text.runtimePreview}
        </button>
      </div>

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
                  onClick={() => void handleUpdate(activeItem.uid)}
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
                onClick={() => viewerRef.current?.create()}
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
                    onClick={() => viewerRef.current?.edit(item)}
                  >
                    {text.profileEditing}
                  </button>
                  {item.type === 'remote' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleUpdate(item.uid)}
                    >
                      {text.profileUpdate}
                    </button>
                  ) : null}
                  <SkinProfileActions
                    item={item}
                    className="btn btn-ghost btn-sm"
                    label={text.profileMore}
                    onEditInfo={() => viewerRef.current?.edit(item)}
                    onSaved={(prev, curr) => {
                      if (prev !== curr && profiles?.current === item.uid) {
                        void enhance()
                      }
                    }}
                  />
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
        <div className="ext-slot">
          <ProfileMore id="Merge" onSave={mergeSave} />
        </div>
        <div className="ext-slot">
          <ProfileMore
            id="Script"
            logInfo={chainLogs.Script}
            onSave={mergeSave}
          />
        </div>
      </div>

      <ProfileViewer
        ref={viewerRef}
        onChange={(isActivating) => {
          void (async () => {
            try {
              await mutateProfiles()
              if (isActivating) await enhance()
            } catch (error) {
              showNotice.error(error)
            }
          })()
        }}
      />
      <ConfigViewer ref={configRef} />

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
        onClose={() => setPendingDelete(null)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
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
