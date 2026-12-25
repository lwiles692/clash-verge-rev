import { getCurrentWindow } from '@tauri-apps/api/window'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import { readTextFile } from '@tauri-apps/plugin-fs'
import { useCallback, useEffect, useRef, useState } from 'react'

import { BaseDialog, type DialogRef } from '@/components/base'
import { EditorViewer } from '@/components/profile/editor-viewer'
import {
  ProfileViewer,
  type ProfileViewerRef,
} from '@/components/profile/profile-viewer'
import { ConfigViewer } from '@/components/setting/mods/config-viewer'
import { useEditorDocument } from '@/hooks/use-editor-document'
import { useProfiles } from '@/hooks/use-profiles'
import {
  createProfile,
  deleteProfile,
  enhanceProfiles,
  getRuntimeLogs,
  readProfileFile,
  saveProfileFile,
  updateProfile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { selectProfile } from '@/services/profiles'
import { revalidateQuery, useQuery } from '@/services/query-client'
import { formatBytes } from '@/skins/shared/format'
import { importProfileWithRetry } from '@/skins/shared/import-profile'
import { SkinProfileActions } from '@/skins/shared/skin-profile-actions'
import { isValidUrl } from '@/utils/network'

import { CsIcon } from './icons'
import {
  formatRelativeSeconds,
  profileHost,
  profileQuota,
  useSurgeChinese,
  useSurgeText,
} from './text'
import { SurgeTopbar } from './ui'

const ExtensionEditor = ({
  id,
  open,
  onClose,
  onSaved,
}: {
  id: 'Merge' | 'Script'
  open: boolean
  onClose: () => void
  onSaved: () => void
}) => {
  const text = useSurgeText()
  const load = useCallback(() => readProfileFile(id), [id])
  const document = useEditorDocument({ open, setOpen: onClose, load })

  const handleSave = async () => {
    const currentValue = document.value
    const result = await mutate(() => saveProfileFile(id, currentValue), {
      id: `save-profile-file:${id}`,
      errorNotice: false,
    })
    if (!result.ok || !result.value) return false
    document.markSaved(currentValue)
    onSaved()
    return true
  }

  return (
    <EditorViewer
      open={open}
      title={
        id === 'Merge'
          ? text('全局扩展配置（Merge）', 'Global merge')
          : text('全局扩展脚本（Script）', 'Global script')
      }
      value={document.value}
      language={id === 'Merge' ? 'yaml' : 'javascript'}
      path={id}
      loading={document.loading}
      dirty={document.dirty}
      onChange={document.setValue}
      onSave={handleSave}
      onClose={onClose}
    />
  )
}

const ProfileFileEditor = ({
  item,
  onClose,
  onSaved,
}: {
  item: IProfileItem
  onClose: () => void
  onSaved: () => void
}) => {
  const text = useSurgeText()
  const uid = item.uid ?? ''
  const load = useCallback(() => readProfileFile(uid), [uid])
  const document = useEditorDocument({ open: true, setOpen: onClose, load })

  const handleSave = async () => {
    const currentValue = document.value
    const result = await mutate(() => saveProfileFile(uid, currentValue), {
      id: `save-profile-file:${uid}`,
      errorNotice: false,
    })
    if (!result.ok || !result.value) return false
    document.markSaved(currentValue)
    onSaved()
    return true
  }

  return (
    <EditorViewer
      open
      title={`${item.name || text('配置文件', 'Profile')} · YAML`}
      value={document.value}
      language="yaml"
      path={uid}
      loading={document.loading}
      dirty={document.dirty}
      onChange={document.setValue}
      onSave={handleSave}
      onClose={onClose}
    />
  )
}

const ProfileCard = ({
  item,
  active,
  updating,
  onSelect,
  onEditInfo,
  onEditFile,
  onUpdate,
  onDelete,
  onSaved,
}: {
  item: IProfileItem
  active: boolean
  updating: boolean
  onSelect: () => void
  onEditInfo: () => void
  onEditFile: () => void
  onUpdate: () => void
  onDelete: () => void
  onSaved: (prev?: string, curr?: string) => void
}) => {
  const text = useSurgeText()
  const zh = useSurgeChinese()
  const quota = profileQuota(item)
  const isRemote = item.type === 'remote'
  const host = profileHost(item)
  const updated = formatRelativeSeconds(item.updated, zh)

  return (
    <div className={`cs-profile-card${active ? ' cs-active' : ''}`}>
      <div className="cs-pc-head">
        <div>
          <div className="cs-pc-title">
            {item.name || text('未命名配置', 'Untitled profile')}
            <span
              className={`cs-status-badge ${active ? 'cs-good' : 'cs-neutral'}`}
            >
              {active
                ? text('当前启用', 'Active')
                : isRemote
                  ? text('备用', 'Standby')
                  : text('本地', 'Local')}
            </span>
          </div>
          <div className="cs-pc-host">
            {host} ·{' '}
            {isRemote
              ? text('远程订阅', 'Remote')
              : text('本地文件', 'Local file')}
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
              {text('已用', 'Used')} {formatBytes(quota.used)} /{' '}
              {formatBytes(quota.total)}
            </span>
            <span>
              {quota.expireDays !== null
                ? text(
                    `剩余 ${formatBytes(quota.total - quota.used)} · ${quota.expireDays} 天后到期`,
                    `${formatBytes(quota.total - quota.used)} left · ${quota.expireDays}d`,
                  )
                : text('长期有效', 'No expiry')}
            </span>
          </div>
        </div>
      ) : (
        <div className="cs-pc-note">
          {isRemote
            ? text(
                '该订阅未返回流量配额信息',
                'This subscription reports no traffic quota',
              )
            : text(
                '本地配置不消耗远程流量配额',
                'Local profiles do not consume remote quota',
              )}
        </div>
      )}

      <div className="cs-pc-actions">
        <div className="cs-pc-action-btns">
          {!active ? (
            <button type="button" className="cs-tiny-btn" onClick={onSelect}>
              {text('启用', 'Activate')}
            </button>
          ) : null}
          {isRemote ? (
            <button
              type="button"
              className="cs-tiny-btn"
              disabled={updating}
              onClick={onUpdate}
            >
              {updating ? text('更新中', 'Updating') : text('更新', 'Update')}
            </button>
          ) : null}
          <button type="button" className="cs-tiny-btn" onClick={onEditFile}>
            {text('YAML', 'YAML')}
          </button>
          <button type="button" className="cs-tiny-btn" onClick={onEditInfo}>
            {text('信息', 'Info')}
          </button>
          <SkinProfileActions
            item={item}
            className="cs-tiny-btn"
            label={text('更多', 'More')}
            onEditInfo={onEditInfo}
            onSaved={onSaved}
          />
          <button
            type="button"
            className="cs-tiny-btn cs-danger"
            onClick={onDelete}
          >
            {text('删除', 'Delete')}
          </button>
        </div>
        <span className="cs-rule-text">
          {isRemote
            ? text('远程订阅', 'Remote')
            : text('本地 YAML', 'Local YAML')}
        </span>
      </div>
    </div>
  )
}

export const Profiles = () => {
  const text = useSurgeText()
  const [url, setUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [editorTarget, setEditorTarget] = useState<'Merge' | 'Script' | null>(
    null,
  )
  const [fileItem, setFileItem] = useState<IProfileItem | null>(null)
  const [pendingDelete, setPendingDelete] = useState<IProfileItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updatingIds, setUpdatingIds] = useState<string[]>([])
  const [updatingAll, setUpdatingAll] = useState(false)

  const updateInFlightRef = useRef(new Set<string>())
  const updatePromisesRef = useRef(new Map<string, Promise<boolean>>())
  const batchInFlightRef = useRef(false)
  const deleteInFlightRef = useRef(false)

  const viewerRef = useRef<ProfileViewerRef>(null)
  const configRef = useRef<DialogRef>(null)
  const { profiles, current, mutateProfiles } = useProfiles()
  const { data: runtimeLogs = {} } = useQuery({
    queryKey: ['getRuntimeLogs'],
    queryFn: getRuntimeLogs,
  })

  const items = (profiles?.items ?? []).filter(
    (item) => item?.type === 'local' || item?.type === 'remote',
  )
  const profileLogs = runtimeLogs
  const scriptFailed = (profileLogs.Script ?? []).some(
    ([level]) => level === 'exception',
  )

  const closeEditor = useCallback(() => setEditorTarget(null), [])
  const closeFileEditor = useCallback(() => setFileItem(null), [])
  const onEnhance = useCallback(async (): Promise<boolean> => {
    try {
      const result = await mutate(() => enhanceProfiles(), {
        id: 'enhance-profiles',
        errorNotice: false,
      })
      void revalidateQuery(['getRuntimeLogs'])
      return result.ok && result.value === true
    } catch (error) {
      showNotice.error(error)
      void revalidateQuery(['getRuntimeLogs'])
      return false
    }
  }, [])
  const onSavedExtension = useCallback(() => {
    void onEnhance().then((activated) => {
      if (!activated) {
        showNotice.warning(
          text(
            '文件已保存，但配置验证/生效失败',
            'File saved, but profile validation/activation failed',
          ),
        )
      }
    })
  }, [onEnhance, text])

  useEffect(() => {
    const importFiles = async (paths: string[]) => {
      let succeeded = 0
      let failed = 0
      for (const file of paths) {
        const name = file.split(/\/|\\/).pop() ?? 'New Profile'
        if (!file.endsWith('.yaml') && !file.endsWith('.yml')) {
          failed += 1
          showNotice.warning(
            text(
              `${name}：仅支持 .yaml / .yml 配置文件`,
              `${name}: only .yaml / .yml files are supported`,
            ),
          )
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
          text(
            `导入完成：成功 ${succeeded} 个，失败 ${failed} 个`,
            `Import finished: ${succeeded} succeeded, ${failed} failed`,
          ),
        )
      }
      if (succeeded > 0) {
        const activated = await onEnhance()
        if (!activated) {
          showNotice.warning(
            text(
              '文件已导入，但配置校验/激活失败，请检查 YAML 内容',
              'Files imported, but validation/activation failed — check the YAML',
            ),
          )
        }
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
  }, [mutateProfiles, onEnhance, text])

  const onImport = useCallback(async () => {
    const submittedUrl = url.trim()
    if (!submittedUrl || importing) return
    if (!isValidUrl(submittedUrl)) {
      showNotice.error(
        text('请输入合法的订阅链接', 'Enter a valid profile URL'),
      )
      return
    }
    setImporting(true)
    try {
      await mutate(() => importProfileWithRetry(submittedUrl), {
        id: 'import-profile',
        errorNotice: false,
        revalidate: [['getProfiles']],
      })
      setUrl((currentValue) =>
        currentValue.trim() === submittedUrl ? '' : currentValue,
      )
      const activated = await onEnhance()
      if (activated) {
        showNotice.success(
          text('订阅导入成功并已激活', 'Profile imported and activated'),
        )
      } else {
        showNotice.warning(
          text(
            '订阅已导入，但配置校验/激活失败，请检查配置内容',
            'Profile imported, but validation/activation failed — check the profile',
          ),
        )
      }
    } catch (error) {
      showNotice.error(error)
    } finally {
      setImporting(false)
    }
  }, [importing, onEnhance, text, url])

  const onPaste = useCallback(async () => {
    try {
      const clipboard = await readText()
      if (clipboard) setUrl(clipboard.trim())
    } catch (error) {
      showNotice.error(error)
    }
  }, [])

  const updateOne = useCallback(
    async (uid: string, notify: boolean): Promise<boolean> => {
      const existing = updatePromisesRef.current.get(uid)
      if (existing) return existing
      updateInFlightRef.current.add(uid)
      setUpdatingIds(Array.from(updateInFlightRef.current))
      const work = (async () => {
        try {
          const result = await mutate(() => updateProfile(uid), {
            id: `update-profile:${uid}`,
            errorNotice: false,
            revalidate: [['getProfiles']],
          })
          return result.ok
        } catch (error) {
          if (notify) showNotice.error(error)
          return false
        }
      })()
      updatePromisesRef.current.set(uid, work)
      try {
        return await work
      } finally {
        updatePromisesRef.current.delete(uid)
        updateInFlightRef.current.delete(uid)
        setUpdatingIds(Array.from(updateInFlightRef.current))
      }
    },
    [],
  )

  const onUpdateAll = useCallback(async () => {
    if (batchInFlightRef.current) return
    const targets = items
      .filter((item) => item.type === 'remote' && item.uid)
      .map((item) => String(item.uid))
    if (targets.length === 0) {
      showNotice.info(
        text('没有需要更新的远程订阅', 'No remote profiles to update'),
      )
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
          text(
            `已更新 ${succeeded} 个远程订阅`,
            `Updated ${succeeded} profiles`,
          ),
          2500,
        )
      } else if (succeeded > 0) {
        showNotice.warning(
          text(
            `部分订阅更新失败：成功 ${succeeded}，失败 ${failed}`,
            `Partial update failure: ${succeeded} succeeded, ${failed} failed`,
          ),
        )
      } else {
        showNotice.error(
          text(
            `全部订阅更新失败（${failed} 个）`,
            `All ${failed} profile updates failed`,
          ),
        )
      }
    } finally {
      batchInFlightRef.current = false
      setUpdatingAll(false)
    }
  }, [items, text, updateOne])

  const confirmDelete = useCallback(async () => {
    const uid = pendingDelete?.uid
    if (!uid || deleteInFlightRef.current) return
    deleteInFlightRef.current = true
    setDeleting(true)
    try {
      await mutate(() => deleteProfile(uid), {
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
  }, [mutateProfiles, pendingDelete?.uid])

  return (
    <>
      <SurgeTopbar
        title={text('订阅配置', 'Profiles')}
        meta={text(
          `${items.length} 个配置 · 2 项全局扩展`,
          `${items.length} profiles · 2 global extensions`,
        )}
      >
        <button
          type="button"
          className="cs-ghost-btn"
          title={text(
            '打开新建配置对话框（支持选择本地类型）',
            'Open the create dialog (local type supported)',
          )}
          onClick={() => viewerRef.current?.create()}
        >
          {text('新建本地配置', 'New local profile')}
        </button>
        <button
          type="button"
          className="cs-ghost-btn"
          onClick={() => {
            void onEnhance()
          }}
        >
          {text('重新激活', 'Reactivate')}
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
            ? text('更新中...', 'Updating...')
            : text('更新全部订阅', 'Update all')}
        </button>
      </SurgeTopbar>

      <div className="cs-workspace">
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
              placeholder={text(
                '粘贴订阅链接（Clash / Mihomo YAML），或直接将 .yaml 文件拖入下方...',
                'Paste a Clash / Mihomo YAML URL, or drop a .yaml file below...',
              )}
            />
            <button
              type="button"
              className="cs-ghost-btn"
              onClick={() => {
                void onPaste()
              }}
            >
              {text('剪贴板粘贴', 'Paste')}
            </button>
            <button
              type="button"
              className="cs-primary-btn"
              disabled={!url.trim() || importing}
              onClick={() => {
                void onImport()
              }}
            >
              {text('导入订阅', 'Import')}
            </button>
          </div>
        </div>

        <div className="cs-profiles-grid">
          {items.map((item) => {
            const uid = item.uid ?? ''
            return (
              <ProfileCard
                key={item.uid ?? item.name}
                item={item}
                active={current?.uid === item.uid}
                updating={updatingIds.includes(uid)}
                onSelect={() => {
                  if (item.uid) selectProfile(item.uid, false, current?.uid)
                }}
                onEditInfo={() => viewerRef.current?.edit(item)}
                onEditFile={() => setFileItem(item)}
                onUpdate={() => {
                  if (item.uid) void updateOne(item.uid, true)
                }}
                onDelete={() => setPendingDelete(item)}
                onSaved={(prev, curr) => {
                  if (prev !== curr && current?.uid === item.uid) {
                    void onEnhance()
                  }
                }}
              />
            )
          })}
          <button
            type="button"
            className="cs-drop-card"
            onClick={() => viewerRef.current?.create()}
          >
            <CsIcon name="cloudUp" size={22} strokeWidth={1.6} />
            <span className="cs-drop-title">
              {text(
                '拖入本地 .yaml / .yml 配置文件',
                'Drop a local .yaml / .yml profile here',
              )}
            </span>
            <span className="cs-drop-sub">
              {text(
                '或点击创建空白本地配置',
                'or click to create an empty local profile',
              )}
            </span>
          </button>
        </div>

        <div className="cs-panel">
          <div className="cs-panel-header cs-bordered">
            <span className="cs-panel-title">
              {text('全局扩展与运行时配置', 'Global extensions & runtime')}
            </span>
            <span className="cs-panel-meta">
              {text(
                '对所有订阅统一追加覆写与脚本处理',
                'Applied to every profile after merging',
              )}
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
                    {text('全局扩展配置（Merge）', 'Global merge')}
                  </div>
                  <div className="cs-set-desc">
                    {text(
                      '统一覆写 DNS、TUN 栈与自定义分流规则',
                      'Overrides DNS, TUN stack and custom routing rules',
                    )}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="cs-status-badge cs-good">
                  {text('已生效', 'Active')}
                </span>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => setEditorTarget('Merge')}
                >
                  {text('编辑', 'Edit')}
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
                    {text('全局扩展脚本（JavaScript）', 'Global script')}
                  </div>
                  <div className="cs-set-desc">
                    {text(
                      '动态注入策略组与节点正则筛选',
                      'Dynamically transforms groups and nodes',
                    )}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  className={`cs-status-badge ${scriptFailed ? 'cs-bad' : 'cs-good'}`}
                >
                  {scriptFailed
                    ? text('执行异常', 'Failed')
                    : text('运行正常', 'Healthy')}
                </span>
                <button
                  type="button"
                  className="cs-ghost-btn"
                  onClick={() => setEditorTarget('Script')}
                >
                  {text('编辑脚本', 'Edit script')}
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
                    {text('运行时最终配置（Runtime YAML）', 'Runtime YAML')}
                  </div>
                  <div className="cs-set-desc">
                    {text(
                      '查看合并订阅、覆写与脚本后实际提交给 Mihomo 内核的完整配置',
                      'Inspect the configuration finally submitted to the Mihomo core',
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="cs-ghost-btn"
                onClick={() => configRef.current?.open()}
              >
                {text('预览配置', 'Preview')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ProfileViewer
        ref={viewerRef}
        onChange={(isActivating) => {
          void mutateProfiles().catch(console.error)
          if (!isActivating) return
          void onEnhance().then((activated) => {
            if (!activated) {
              showNotice.warning(
                text(
                  '配置校验/激活失败，请检查配置内容',
                  'Validation/activation failed — check the profile',
                ),
              )
            }
          })
        }}
      />
      <ConfigViewer ref={configRef} />
      {editorTarget ? (
        <ExtensionEditor
          key={editorTarget}
          id={editorTarget}
          open
          onClose={closeEditor}
          onSaved={onSavedExtension}
        />
      ) : null}
      {fileItem?.uid ? (
        <ProfileFileEditor
          key={fileItem.uid}
          item={fileItem}
          onClose={closeFileEditor}
          onSaved={onSavedExtension}
        />
      ) : null}
      <BaseDialog
        open={Boolean(pendingDelete)}
        title={text('删除配置', 'Delete profile')}
        okBtn={text('删除', 'Delete')}
        cancelBtn={text('取消', 'Cancel')}
        loading={deleting}
        disableOk={deleting}
        disableCancel={deleting}
        onOk={() => {
          void confirmDelete()
        }}
        onCancel={() => {
          if (!deleting) setPendingDelete(null)
        }}
        onClose={() => {
          if (!deleting) setPendingDelete(null)
        }}
      >
        <p>
          {text(
            `确定删除配置「${pendingDelete?.name ?? ''}」吗？本地文件与相关设置将被移除，此操作不可撤销。`,
            `Delete "${pendingDelete?.name ?? ''}"? Its local file and related settings will be removed permanently.`,
          )}
        </p>
      </BaseDialog>
    </>
  )
}
