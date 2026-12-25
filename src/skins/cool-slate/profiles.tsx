import { getCurrentWindow } from '@tauri-apps/api/window'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import { readTextFile } from '@tauri-apps/plugin-fs'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useProfiles } from '@/hooks/use-profiles'
import { createProfile, deleteProfile, getRuntimeLogs } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { getProfileSwitch, selectProfile } from '@/services/profiles'
import { useQuery } from '@/services/query-client'
import { formatBytes } from '@/skins/shared/format'
import { SkinProfileActions } from '@/skins/shared/skin-profile-actions'
import {
  importSkinProfile,
  useProfileOperations,
} from '@/skins/shared/use-profile-operations'
import { isValidUrl } from '@/utils/network'

import { CsIcon } from './icons'
import {
  formatRelativeSeconds,
  profileHost,
  profileQuota,
  useSurgeChinese,
  useSurgeText,
} from './text'
import { CsModal, SurgeTopbar } from './ui'

const ProfileCard = memo(
  ({
    item,
    active,
    updating,
    onSelect,
    onEditInfo,
    onEditFile,
    onUpdate,
    onDelete,
    onMenu,
    protectedItem,
  }: {
    item: IProfileItem
    active: boolean
    updating: boolean
    onSelect: () => void
    onEditInfo: () => void
    onEditFile: () => void
    onUpdate: () => void
    onDelete: () => void
    onMenu: React.MouseEventHandler<HTMLElement>
    protectedItem: boolean
  }) => {
    const text = useSurgeText()
    const zh = useSurgeChinese()
    const quota = profileQuota(item)
    const isRemote = item.type === 'remote'
    const host = profileHost(item)
    const updated = formatRelativeSeconds(item.updated, zh)

    return (
      <div
        onContextMenu={onMenu}
        className={`cs-profile-card${active ? ' cs-active' : ''}`}
      >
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
            <button
              type="button"
              className="cs-tiny-btn"
              aria-haspopup="menu"
              onClick={onMenu}
            >
              {text('更多', 'More')}
            </button>
            <button
              type="button"
              className="cs-tiny-btn cs-danger"
              disabled={protectedItem}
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
  },
)

const CsProfileImportBar = memo(
  ({ onEnhance }: { onEnhance: (failure?: string) => Promise<boolean> }) => {
    const text = useSurgeText()
    const [url, setUrl] = useState('')
    const [importing, setImporting] = useState(false)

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
        if (!(await importSkinProfile(submittedUrl))) return
        setUrl((currentValue) =>
          currentValue.trim() === submittedUrl ? '' : currentValue,
        )
        await onEnhance(
          text(
            '订阅已导入，但配置校验/激活失败，请检查配置内容',
            'Profile imported, but validation/activation failed — check the profile',
          ),
        )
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
            placeholder={text(
              '粘贴 Clash / Mihomo YAML 订阅链接，或直接将 .yaml 文件拖入下方...',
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
    )
  },
)

export const Profiles = () => {
  const text = useSurgeText()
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
  } = operations
  const updatingSet = useMemo(() => new Set(updatingIds), [updatingIds])
  const [pendingDelete, setPendingDelete] = useState<IProfileItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updatingAll, setUpdatingAll] = useState(false)

  const batchInFlightRef = useRef(false)
  const deleteInFlightRef = useRef(false)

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

  useEffect(() => {
    const importFiles = async (paths: string[]) => {
      let succeeded = 0
      let failed = 0
      for (const file of paths) {
        const name = file.split(/\/|\\/).pop() ?? text('新配置', 'New Profile')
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
        await onEnhance(
          text(
            '文件已导入，但配置校验/激活失败，请检查 YAML 内容',
            'Files imported, but validation/activation failed — check the YAML',
          ),
        )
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
    if (uid === profiles?.current || uid === getProfileSwitch()?.profile) {
      showNotice.warning(
        text('无法删除当前配置', 'Cannot delete the active profile'),
      )
      setPendingDelete(null)
      return
    }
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
  }, [mutateProfiles, pendingDelete?.uid, profiles, text])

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
          onClick={() => open({ kind: 'info' })}
        >
          {text('新建本地配置', 'New local profile')}
        </button>
        <button
          type="button"
          className="cs-ghost-btn"
          disabled={reactivating || !!profileSwitch}
          onClick={reactivate}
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
        <CsProfileImportBar onEnhance={onEnhance} />

        <div className="cs-profiles-grid">
          {items.map((item) => {
            const uid = item.uid ?? ''
            return (
              <ProfileCard
                key={item.uid ?? item.name}
                item={item}
                active={current?.uid === item.uid}
                updating={updatingSet.has(uid)}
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
                    {text('全局扩展配置', 'Global merge')}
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
                  onClick={() => open({ kind: 'global-merge' })}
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
                    {text('全局扩展脚本', 'Global script')}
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
                  onClick={() => open({ kind: 'global-script' })}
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
                    {text('运行时最终配置', 'Runtime YAML')}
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
                onClick={() => open({ kind: 'runtime' })}
              >
                {text('预览配置', 'Preview')}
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
        onEnhance={() =>
          void onEnhance(
            text(
              '文件已保存，但配置验证/生效失败',
              'File saved, but profile validation/activation failed',
            ),
          )
        }
      />
      <CsModal
        open={!!pendingDelete}
        title={text('删除配置', 'Delete profile')}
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
              {text('取消', 'Cancel')}
            </button>
            <button
              className="cs-tiny-btn cs-danger"
              disabled={deleting}
              onClick={confirmDelete}
            >
              {text('删除', 'Delete')}
            </button>
          </>
        }
      >
        <p>
          {text(
            `确定删除配置「${pendingDelete?.name ?? ''}」吗？本地文件与相关设置将被移除，此操作不可撤销。`,
            `Delete "${pendingDelete?.name ?? ''}"? Its local file and related settings will be removed permanently.`,
          )}
        </p>
      </CsModal>
    </>
  )
}
