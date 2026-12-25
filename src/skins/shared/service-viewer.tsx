import { useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import { useServiceInstaller } from '@/hooks/use-service-installer'
import { useServiceUninstaller } from '@/hooks/use-service-uninstaller'
import { useSystemState } from '@/hooks/use-system-state'
import { showNotice } from '@/services/notice-service'

import type { ModalProps } from './native-modal'

export function ServiceViewer({
  Modal,
  onClose,
}: {
  Modal: ComponentType<ModalProps>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { runState, isLoading, mutateSystemState } = useSystemState()
  const { installServiceAndRestartCore } = useServiceInstaller()
  const { uninstallServiceAndStartSidecar } = useServiceUninstaller()
  const [pending, setPending] = useState(false)
  const installed = runState.serviceUsable
  const busy = pending || runState.opInFlight || isLoading
  const changeService = async () => {
    if (busy) return
    setPending(true)
    try {
      if (installed) {
        await uninstallServiceAndStartSidecar().catch(showNotice.error)
      } else {
        await installServiceAndRestartCore().catch(console.error)
        await mutateSystemState().catch(showNotice.error)
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal
      open
      size={420}
      title={t('home.components.systemInfo.badges.serviceMode')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="skin-button" onClick={onClose}>
            {t('shared.actions.close')}
          </button>
          <button
            type="button"
            className={
              installed ? 'skin-button skin-error' : 'skin-button primary'
            }
            disabled={busy}
            onClick={changeService}
          >
            {t(
              installed
                ? 'settings.sections.proxyControl.actions.uninstallService'
                : 'settings.sections.proxyControl.actions.installService',
            )}
          </button>
        </>
      }
    >
      {installed
        ? t('skin.helpers.serviceReady')
        : t('skin.helpers.installServiceConfirm')}
    </Modal>
  )
}
