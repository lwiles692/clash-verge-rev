import { useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import { showNotice } from '@/services/notice-service'

import type { ModalProps } from './native-modal'
import type { SkinTestForm, SkinTestItem } from './use-skin-tests'

const toForm = (item?: SkinTestItem): SkinTestForm => ({
  name: item?.name ?? '',
  icon: item?.icon ?? '',
  url: item?.url ?? '',
})

export function SkinTestFormModal({
  Modal,
  item,
  onClose,
  onSave,
}: {
  Modal: ComponentType<ModalProps>
  item?: SkinTestItem
  onClose: () => void
  onSave: (form: SkinTestForm) => Promise<void> | void
}) {
  const { t } = useTranslation()
  const [form, setForm] = useState<SkinTestForm>(() => toForm(item))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const update = (patch: Partial<SkinTestForm>) => {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  const save = async () => {
    if (saving) return
    if (!form.name.trim()) {
      setError(t('tests.modals.test.errors.nameRequired'))
      return
    }
    if (!form.url.trim()) {
      setError(t('tests.modals.test.errors.urlRequired'))
      return
    }
    setError('')
    setSaving(true)
    try {
      await onSave({
        name: form.name.trim(),
        icon: form.icon,
        url: form.url.trim(),
      })
      onClose()
    } catch (err) {
      showNotice.error('tests.modals.test.errors.saveFailed', err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      size={420}
      title={t(
        item
          ? 'tests.modals.test.title.edit'
          : 'tests.modals.test.title.create',
      )}
      onClose={() => {
        if (!saving) onClose()
      }}
      footer={
        <>
          <button
            type="button"
            className="skin-button"
            disabled={saving}
            onClick={onClose}
          >
            {t('shared.actions.cancel')}
          </button>
          <button
            type="button"
            className="skin-button primary"
            disabled={saving}
            onClick={save}
          >
            {t(saving ? 'shared.statuses.saving' : 'shared.actions.save')}
          </button>
        </>
      }
    >
      <div className="skin-stack" inert={saving}>
        <label className="skin-field">
          {t('shared.labels.name')}
          <input
            value={form.name}
            onChange={(event) => update({ name: event.target.value })}
          />
        </label>
        <label className="skin-field">
          {t('shared.labels.icon')}
          <textarea
            rows={4}
            value={form.icon}
            onChange={(event) => update({ icon: event.target.value })}
          />
        </label>
        <label className="skin-field">
          {t('tests.modals.test.fields.url')}
          <textarea
            rows={2}
            value={form.url}
            onChange={(event) => update({ url: event.target.value })}
          />
        </label>
        {error && (
          <span className="skin-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </Modal>
  )
}
