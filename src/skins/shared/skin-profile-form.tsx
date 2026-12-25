import { useLockFn } from 'ahooks'
import { useState, type ComponentType } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  MIN_UPDATE_INTERVAL,
  submitProfile,
} from '@/components/profile/submit-profile'
import { errorDetail } from '@/services/notice-service'
import { version } from '@root/package.json'

import type { ModalProps } from './native-modal'

export function SkinProfileForm({
  Modal,
  item,
  onClose,
  onChange,
}: {
  Modal: ComponentType<ModalProps>
  item?: IProfileItem
  onClose: () => void
  onChange: () => void
}) {
  const { t } = useTranslation()
  const { register, watch, setValue, getValues, handleSubmit } =
    useForm<IProfileItem>({
      defaultValues: {
        type: 'remote',
        name: '',
        desc: '',
        url: '',
        ...item,
        option: {
          self_proxy: false,
          with_proxy: false,
          ...item?.option,
          allow_auto_update: item?.option?.allow_auto_update ?? true,
        },
      },
    })
  const [file, setFile] = useState<File>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const remote = watch('type') === 'remote'
  const interval = Number(watch('option.update_interval'))
  const save = useLockFn(
    handleSubmit(async (form) => {
      setError('')
      setSaving(true)
      try {
        await submitProfile(
          form,
          !!item,
          !remote && file ? await file.text() : null,
        )
        onClose()
        onChange()
      } catch (err) {
        setError(errorDetail(err))
      } finally {
        setSaving(false)
      }
    }),
  )
  return (
    <Modal
      open
      size={570}
      title={t(
        item
          ? 'profiles.modals.profileForm.title.edit'
          : 'profiles.modals.profileForm.title.create',
      )}
      onClose={() => {
        if (!saving) onClose()
      }}
      footer={
        <>
          <button className="skin-button" disabled={saving} onClick={onClose}>
            {t('shared.actions.cancel')}
          </button>
          <button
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
        <div className="skin-fields">
          <label className="skin-field">
            {t('profiles.modals.profileForm.fields.type')}
            <select {...register('type')}>
              <option value="remote">
                {t('profiles.modals.profileForm.types.remote')}
              </option>
              <option value="local">
                {t('profiles.modals.profileForm.types.local')}
              </option>
            </select>
          </label>
          <label className="skin-field">
            {t('shared.labels.name')}
            <input {...register('name')} />
          </label>
        </div>
        <label className="skin-field">
          {t('profiles.modals.profileForm.fields.description')}
          <input {...register('desc')} />
        </label>
        {!item && (
          <label hidden={remote} className={remote ? undefined : 'skin-field'}>
            {t('profiles.components.fileInput.chooseFile')}
            <input
              type="file"
              accept=".yaml,.yml"
              onChange={(e) => {
                const next = e.target.files?.[0]
                setFile(next)
                if (next && !getValues('name')) setValue('name', next.name)
              }}
            />
          </label>
        )}
        {remote && (
          <>
            <label className="skin-field">
              {t('profiles.modals.profileForm.fields.subscriptionUrl')}
              <textarea {...register('url')} />
            </label>
            <label className="skin-field">
              {t('profiles.modals.profileForm.fields.userAgent')}
              <input
                placeholder={'clash-verge/v' + version}
                {...register('option.user_agent')}
              />
            </label>
            <div className="skin-fields">
              <label className="skin-field">
                {t('profiles.modals.profileForm.fields.httpTimeout')} (
                {t('shared.units.seconds')})
                <input
                  type="number"
                  placeholder="60"
                  {...register('option.timeout_seconds')}
                />
              </label>
              <label className="skin-field">
                {t('profiles.modals.profileForm.fields.updateInterval')} (
                {t('shared.units.minutes')})
                <input type="number" {...register('option.update_interval')} />
              </label>
            </div>
            {interval > 0 && interval < MIN_UPDATE_INTERVAL && (
              <small>
                {t('profiles.modals.profileForm.warnings.frequentUpdate', {
                  minutes: MIN_UPDATE_INTERVAL,
                })}
              </small>
            )}
            <label className="skin-check">
              <input
                type="checkbox"
                {...register('option.with_proxy', {
                  onChange: (e) => {
                    if (e.target.checked) setValue('option.self_proxy', false)
                  },
                })}
              />
              {t('profiles.modals.profileForm.fields.useSystemProxy')}
            </label>
            <label className="skin-check">
              <input
                type="checkbox"
                {...register('option.self_proxy', {
                  onChange: (e) => {
                    if (e.target.checked) setValue('option.with_proxy', false)
                  },
                })}
              />
              {t('profiles.modals.profileForm.fields.useClashProxy')}
            </label>
            <label className="skin-check">
              <input
                type="checkbox"
                {...register('option.allow_auto_update')}
              />
              {t('profiles.modals.profileForm.fields.allowAutoUpdate')}
            </label>
            <label className="skin-check">
              <input
                type="checkbox"
                {...register('option.danger_accept_invalid_certs')}
              />
              {t('profiles.modals.profileForm.fields.acceptInvalidCerts')}
            </label>
          </>
        )}
        {error && (
          <span className="skin-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </Modal>
  )
}
