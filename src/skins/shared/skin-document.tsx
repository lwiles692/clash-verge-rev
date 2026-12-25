import { useLockFn } from 'ahooks'
import {
  useCallback,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { MonacoEditor } from '@/components/base/monaco-editor'
import { DEFAULT_SCRIPT } from '@/components/profile/default-script'
import { useEditorDocument } from '@/hooks/use-editor-document'
import {
  getRuntimeYaml,
  readProfileFile,
  saveProfileFile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { errorDetail } from '@/services/notice-service'
import { useThemeMode } from '@/services/states'

import type { ModalProps } from './native-modal'

export interface EditorProps {
  Modal: ComponentType<ModalProps>
  title: string
  uid: string
  onClose: () => void
  onSaved: (prev: string, next: string) => void
}

export function SkinCode({
  path,
  value,
  onChange,
}: {
  path: string
  value: string
  onChange?: (text: string) => void
}) {
  const theme = useThemeMode()
  return (
    <div className="skin-editor">
      <MonacoEditor
        height="100%"
        theme={theme === 'light' ? 'light' : 'vs-dark'}
        path={path}
        language={path.endsWith('.js') ? 'javascript' : 'yaml'}
        value={value}
        onChange={(next) => onChange?.(next ?? '')}
        options={{
          automaticLayout: true,
          readOnly: !onChange,
          minimap: { enabled: false },
          tabSize: 2,
          renderValidationDecorations: 'on',
        }}
      />
    </div>
  )
}

export function EditorModal({
  Modal,
  title,
  uid,
  onClose,
  onSaved,
  prev,
  getText,
  actions,
  children,
  readOnly,
}: EditorProps & {
  prev: string | undefined
  getText: () => string
  actions?: ReactNode
  children: ReactNode
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const save = useLockFn(async () => {
    if (prev === undefined || readOnly) return
    setError('')
    setSaving(true)
    try {
      const next = getText()
      if (prev !== next) {
        const result = await mutate(() => saveProfileFile(uid, next), {
          id: 'save-profile-file:' + uid,
          errorNotice: false,
        })
        if (!result.ok || !result.value) {
          setError(t('shared.feedback.notifications.common.saveFailed'))
          return
        }
        onSaved(prev, next)
      }
      onClose()
    } catch (err) {
      setError(errorDetail(err))
    } finally {
      setSaving(false)
    }
  })
  return (
    <Modal
      open
      size={1060}
      title={title}
      onClose={() => {
        if (!saving) onClose()
      }}
      actions={<div inert={saving}>{actions}</div>}
      footer={
        <>
          {error && (
            <span role="alert" className="skin-error">
              {error}
            </span>
          )}
          <button className="skin-button" disabled={saving} onClick={onClose}>
            {t(readOnly ? 'shared.actions.close' : 'shared.actions.cancel')}
          </button>
          {!readOnly && (
            <button
              className="skin-button primary"
              disabled={prev === undefined || saving}
              onClick={save}
            >
              {t(saving ? 'shared.statuses.saving' : 'shared.actions.save')}
            </button>
          )}
        </>
      }
    >
      <div inert={saving}>
        {prev === undefined ? t('shared.statuses.loading') : children}
      </div>
    </Modal>
  )
}

export function SkinDocument({
  kind,
  ...props
}: EditorProps & {
  kind:
    | 'profile'
    | 'merge'
    | 'script'
    | 'global-merge'
    | 'global-script'
    | 'runtime'
}) {
  const { uid, onClose } = props
  const { t } = useTranslation()
  const runtime = kind === 'runtime'
  const load = useCallback(
    () => (runtime ? getRuntimeYaml() : readProfileFile(uid)),
    [runtime, uid],
  )
  const doc = useEditorDocument({ open: true, setOpen: onClose, load })
  const path = runtime
    ? 'runtime-config.yaml'
    : kind + ':' + uid + (kind.endsWith('script') ? '.js' : '.yaml')
  return (
    <EditorModal
      {...props}
      readOnly={runtime}
      prev={doc.loading ? undefined : doc.savedValue}
      getText={() => doc.value}
      actions={
        kind === 'global-script' && (
          <button
            disabled={doc.loading}
            className="skin-button"
            onClick={() => doc.setValue(DEFAULT_SCRIPT)}
          >
            {t('shared.actions.resetToDefault')}
          </button>
        )
      }
    >
      <SkinCode
        path={path}
        value={doc.value}
        onChange={runtime ? undefined : doc.setValue}
      />
    </EditorModal>
  )
}
