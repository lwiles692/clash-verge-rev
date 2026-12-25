import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { QRCodeSVG } from 'qrcode.react'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import { viewProfile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import { getProfileSwitch, selectProfile } from '@/services/profiles'
import { openExternalUrl } from '@/utils/open-external-url'

import type { ModalProps } from './native-modal'
import { SkinDocument } from './skin-document'
import { SkinMenu } from './skin-menu'
import { SkinProfileForm } from './skin-profile-form'
import { SkinSequenceEditor } from './skin-sequence-editor'
import type { useProfileOperations } from './use-profile-operations'
export function SkinProfileActions({
  Modal,
  operations,
  current,
  onDelete,
  onChange,
  onEnhance,
}: {
  Modal: ComponentType<ModalProps>
  operations: ReturnType<typeof useProfileOperations>
  current: string | null | undefined
  onDelete: (item: IProfileItem) => void
  onChange: () => void
  onEnhance: () => void
}) {
  const { t } = useTranslation()
  const { action, close, open, profileSwitch, updatingIds, updateOne } =
    operations
  if (!action) return null
  const { kind } = action
  if (kind === 'info')
    return (
      <SkinProfileForm
        Modal={Modal}
        item={action.item}
        onClose={close}
        onChange={() => {
          onChange()
          if (action.item?.uid && action.item.uid === current) onEnhance()
        }}
      />
    )
  const item = 'item' in action ? action.item : undefined
  const uid = item?.uid ?? ''
  const option = item?.option
  if (kind === 'menu') {
    const target = action.item
    const updating = updatingIds.includes(uid)
    const button = (
      label: string,
      run: () => void,
      disabled = false,
      className?: string,
    ) => (
      <button
        type="button"
        role="menuitem"
        className={className}
        disabled={disabled}
        onClick={() => {
          close()
          run()
        }}
      >
        {label}
      </button>
    )
    return (
      <SkinMenu position={action} close={close}>
        {target.home &&
          button(
            t('profiles.components.menu.home'),
            () => void openExternalUrl(target.home!).catch(showNotice.error),
          )}
        {button(
          t('profiles.components.menu.select'),
          () => {
            if (getProfileSwitch())
              showNotice.warning(
                'profiles.page.feedback.notifications.switchBusy',
              )
            else selectProfile(uid, true, current)
          },
          !!profileSwitch,
        )}
        {target.url &&
          button(t('profiles.components.menu.shareQrCode'), () =>
            open({ kind: 'qr', item: target }),
          )}
        {button(t('profiles.components.menu.editInfo'), () =>
          open({ kind: 'info', item: target }),
        )}
        {button(t('profiles.components.menu.editFile'), () =>
          open({ kind: 'profile', item: target }),
        )}
        {button(
          t('profiles.components.menu.editRules'),
          () => open({ kind: 'rules', item: target }),
          !option?.rules,
        )}
        {button(
          t('profiles.components.menu.editProxies'),
          () => open({ kind: 'proxies', item: target }),
          !option?.proxies,
        )}
        {button(
          t('profiles.components.menu.editGroups'),
          () => open({ kind: 'groups', item: target }),
          !option?.groups,
        )}
        {button(
          t('profiles.components.menu.extendConfig'),
          () => open({ kind: 'merge', item: target }),
          !option?.merge,
        )}
        {button(
          t('profiles.components.menu.extendScript'),
          () => open({ kind: 'script', item: target }),
          !option?.script,
        )}
        {button(
          t('profiles.components.menu.openFile'),
          () =>
            void mutate(() => viewProfile(uid), { id: 'view-profile' }).catch(
              () => {},
            ),
        )}
        {target.url &&
          button(
            t('profiles.components.menu.update'),
            () =>
              void updateOne(uid, true, {
                with_proxy: false,
                self_proxy: false,
              }),
            updating,
          )}
        {target.url &&
          button(
            t('profiles.components.menu.updateViaProxy'),
            () =>
              void updateOne(uid, true, {
                with_proxy: !option?.self_proxy,
                self_proxy: !!option?.self_proxy,
              }),
            updating,
          )}
        {button(
          t('shared.actions.delete'),
          () => onDelete(target),
          current === uid || profileSwitch?.profile === uid,
          'skin-delete',
        )}
      </SkinMenu>
    )
  }
  if (kind === 'qr') {
    const url = item?.url ?? ''
    return (
      <Modal
        open
        title={t('profiles.modals.qrViewer.title')}
        onClose={close}
        footer={
          <button className="skin-button" onClick={close}>
            {t('shared.actions.close')}
          </button>
        }
      >
        <div className="skin-stack">
          <strong>{item?.name}</strong>
          <QRCodeSVG
            value={url}
            size={224}
            marginSize={4}
            style={{ justifySelf: 'center' }}
          />
          <label className="skin-field">
            {t('profiles.modals.profileForm.fields.subscriptionUrl')}
            <textarea readOnly value={url} />
          </label>
          <button
            className="skin-button primary"
            onClick={() =>
              void mutate(() => writeText(url), {
                id: 'copy-subscription',
                successNotice:
                  'shared.feedback.notifications.common.copySuccess',
              }).catch(() => {})
            }
          >
            {t('settings.sections.externalController.tooltips.copy')}
          </button>
        </div>
      </Modal>
    )
  }
  const props = {
    Modal,
    onClose: close,
    onSaved: (prev: string, next: string) => {
      if (prev === next) return
      if (kind === 'global-merge' || kind === 'global-script') onEnhance()
      else operations.onFileSaved()
    },
  }
  if (kind === 'rules' || kind === 'proxies' || kind === 'groups') {
    const property = option?.[kind]
    return property && item ? (
      <SkinSequenceEditor
        key={property}
        {...props}
        kind={kind}
        item={item}
        uid={property}
        title={t(
          kind === 'rules'
            ? 'profiles.components.menu.editRules'
            : kind === 'proxies'
              ? 'profiles.components.menu.editProxies'
              : 'profiles.components.menu.editGroups',
        )}
      />
    ) : null
  }
  const titles = {
    profile: t('profiles.components.menu.editFile'),
    merge: t('profiles.components.menu.extendConfig'),
    script: t('profiles.components.menu.extendScript'),
    'global-merge': t('profiles.components.more.global.merge'),
    'global-script': t('profiles.components.more.global.script'),
    runtime: t('profiles.page.actions.viewRuntimeConfig'),
  }
  const id =
    kind === 'global-merge'
      ? 'Merge'
      : kind === 'global-script'
        ? 'Script'
        : kind === 'profile'
          ? uid
          : kind === 'runtime'
            ? 'runtime'
            : option?.[kind]
  return id ? (
    <SkinDocument
      key={id}
      {...props}
      uid={id}
      kind={kind}
      title={titles[kind]}
    />
  ) : null
}
