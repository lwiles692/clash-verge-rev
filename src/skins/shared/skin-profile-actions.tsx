import { Menu, MenuItem } from '@mui/material'
import { useCallback, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { EditorViewer } from '@/components/profile/editor-viewer'
import { GroupsEditorViewer } from '@/components/profile/groups-editor-viewer'
import { ProxiesEditorViewer } from '@/components/profile/proxies-editor-viewer'
import { QrViewer } from '@/components/profile/qr-viewer'
import { RulesEditorViewer } from '@/components/profile/rules-editor-viewer'
import { useEditorDocument } from '@/hooks/use-editor-document'
import { useProfiles } from '@/hooks/use-profiles'
import {
  readProfileFile,
  saveProfileFile,
  updateProfile,
  viewProfile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { openExternalUrl } from '@/utils/open-external-url'

type EditorKind = 'file' | 'merge' | 'script'

const ProfileDocumentEditor = ({
  uid,
  title,
  language,
  onClose,
  onSaved,
}: {
  uid: string
  title: string
  language: 'yaml' | 'javascript'
  onClose: () => void
  onSaved: (prev?: string, curr?: string) => void
}) => {
  const load = useCallback(() => readProfileFile(uid), [uid])
  const document = useEditorDocument({ open: true, setOpen: onClose, load })

  const handleSave = async () => {
    const currentValue = document.value
    const result = await mutate(() => saveProfileFile(uid, currentValue), {
      id: `save-profile-file:${uid}`,
      errorNotice: false,
    })
    if (!result.ok || !result.value) return false
    onSaved(document.savedValue, currentValue)
    document.markSaved(currentValue)
    return true
  }

  return (
    <EditorViewer
      open
      title={title}
      value={document.value}
      language={language}
      path={uid}
      loading={document.loading}
      dirty={document.dirty}
      onChange={document.setValue}
      onSave={handleSave}
      onClose={onClose}
    />
  )
}

export const SkinProfileActions = ({
  item,
  className,
  label,
  onEditInfo,
  onSaved,
}: {
  item: IProfileItem
  className: string
  label: string
  onEditInfo: () => void
  onSaved: (prev?: string, curr?: string) => void
}) => {
  const { t } = useTranslation()
  const { mutateProfiles } = useProfiles()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [editor, setEditor] = useState<EditorKind | null>(null)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [proxiesOpen, setProxiesOpen] = useState(false)
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const option = item.option
  const uid = item.uid ?? ''

  const closeMenu = () => setAnchor(null)

  const update = async (viaProxy: boolean) => {
    closeMenu()
    const payload = viaProxy
      ? item.option?.self_proxy
        ? { with_proxy: false, self_proxy: true }
        : { with_proxy: true, self_proxy: false }
      : { with_proxy: false, self_proxy: false }
    try {
      await mutate(() => updateProfile(uid, payload), {
        id: `update-profile:${uid}`,
        errorNotice: false,
      })
      await mutateProfiles()
    } catch (error) {
      showNotice.error(error)
    }
  }

  const openFile = async () => {
    closeMenu()
    try {
      await mutate(() => viewProfile(uid), {
        id: 'view-profile',
        errorNotice: false,
      })
    } catch (error) {
      showNotice.error(error)
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        onClick={(event: MouseEvent<HTMLButtonElement>) =>
          setAnchor(event.currentTarget)
        }
      >
        {label}
      </button>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={closeMenu}
        onContextMenu={(event) => event.preventDefault()}
      >
        {item.home ? (
          <MenuItem
            onClick={() => {
              closeMenu()
              void openExternalUrl(item.home!).catch(showNotice.error)
            }}
          >
            {t('profiles.components.menu.home')}
          </MenuItem>
        ) : null}
        {item.url ? (
          <MenuItem
            onClick={() => {
              closeMenu()
              setQrOpen(true)
            }}
          >
            {t('profiles.components.menu.shareQrCode')}
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            closeMenu()
            onEditInfo()
          }}
        >
          {t('profiles.components.menu.editInfo')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu()
            setEditor('file')
          }}
        >
          {t('profiles.components.menu.editFile')}
        </MenuItem>
        <MenuItem
          disabled={!option?.rules}
          onClick={() => {
            closeMenu()
            setRulesOpen(true)
          }}
        >
          {t('profiles.components.menu.editRules')}
        </MenuItem>
        <MenuItem
          disabled={!option?.proxies}
          onClick={() => {
            closeMenu()
            setProxiesOpen(true)
          }}
        >
          {t('profiles.components.menu.editProxies')}
        </MenuItem>
        <MenuItem
          disabled={!option?.groups}
          onClick={() => {
            closeMenu()
            setGroupsOpen(true)
          }}
        >
          {t('profiles.components.menu.editGroups')}
        </MenuItem>
        <MenuItem
          disabled={!option?.merge}
          onClick={() => {
            closeMenu()
            setEditor('merge')
          }}
        >
          {t('profiles.components.menu.extendConfig')}
        </MenuItem>
        <MenuItem
          disabled={!option?.script}
          onClick={() => {
            closeMenu()
            setEditor('script')
          }}
        >
          {t('profiles.components.menu.extendScript')}
        </MenuItem>
        <MenuItem onClick={() => void openFile()}>
          {t('profiles.components.menu.openFile')}
        </MenuItem>
        {item.url ? (
          <MenuItem onClick={() => void update(false)}>
            {t('profiles.components.menu.update')}
          </MenuItem>
        ) : null}
        {item.url ? (
          <MenuItem onClick={() => void update(true)}>
            {t('profiles.components.menu.updateViaProxy')}
          </MenuItem>
        ) : null}
      </Menu>
      {qrOpen && item.url ? (
        <QrViewer
          open
          value={item.url}
          title={item.name ?? undefined}
          onClose={() => setQrOpen(false)}
        />
      ) : null}
      {editor === 'file' ? (
        <ProfileDocumentEditor
          uid={uid}
          title={t('profiles.components.menu.editFile')}
          language="yaml"
          onClose={() => setEditor(null)}
          onSaved={onSaved}
        />
      ) : null}
      {editor === 'merge' && option?.merge ? (
        <ProfileDocumentEditor
          uid={option.merge}
          title={t('profiles.components.menu.extendConfig')}
          language="yaml"
          onClose={() => setEditor(null)}
          onSaved={onSaved}
        />
      ) : null}
      {editor === 'script' && option?.script ? (
        <ProfileDocumentEditor
          uid={option.script}
          title={t('profiles.components.menu.extendScript')}
          language="javascript"
          onClose={() => setEditor(null)}
          onSaved={onSaved}
        />
      ) : null}
      {rulesOpen ? (
        <RulesEditorViewer
          groupsUid={option?.groups ?? ''}
          mergeUid={option?.merge ?? ''}
          profileUid={uid}
          property={option?.rules ?? ''}
          open
          onSave={onSaved}
          onClose={() => setRulesOpen(false)}
        />
      ) : null}
      {proxiesOpen ? (
        <ProxiesEditorViewer
          profileUid={uid}
          property={option?.proxies ?? ''}
          open
          onSave={onSaved}
          onClose={() => setProxiesOpen(false)}
        />
      ) : null}
      {groupsOpen ? (
        <GroupsEditorViewer
          mergeUid={option?.merge ?? ''}
          proxiesUid={option?.proxies ?? ''}
          profileUid={uid}
          property={option?.groups ?? ''}
          open
          onSave={onSaved}
          onClose={() => setGroupsOpen(false)}
        />
      ) : null}
    </>
  )
}
