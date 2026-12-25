import i18n from 'i18next'

import { createProfile, patchProfile } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'

export const MIN_UPDATE_INTERVAL = 1440

export async function submitProfile(
  form: Partial<IProfileItem>,
  editing: boolean,
  fileData: string | null,
) {
  const { type, uid } = form
  if (!type)
    throw new Error(
      i18n.t(($) => $.profiles.modals.profileForm.errors.typeRequired),
    )
  if (type === 'remote' && !form.url)
    throw new Error(
      i18n.t(($) => $.profiles.modals.profileForm.errors.urlRequired),
    )
  if (editing && !uid)
    throw new Error(
      i18n.t(($) => $.profiles.modals.profileForm.errors.uidMissing),
    )
  const option: IProfileOption | undefined = form.option
    ? { ...form.option }
    : undefined
  if (option) {
    option.timeout_seconds = option.timeout_seconds
      ? Number(option.timeout_seconds)
      : undefined
    option.update_interval = option.update_interval
      ? Number(option.update_interval)
      : undefined
    if (option.user_agent === '') option.user_agent = undefined
  }
  const item = {
    type,
    name: form.name || type + ' file',
    desc: form.desc,
    option,
    ...(type === 'remote' ? { url: form.url } : {}),
  }
  const originalOptions = {
    with_proxy: option?.with_proxy,
    self_proxy: option?.self_proxy,
  }
  const save = async () => {
    const write = (payload: typeof item) =>
      editing && uid
        ? patchProfile(uid, payload)
        : createProfile(payload, fileData)
    try {
      await write(item)
    } catch (err) {
      if (type !== 'remote') throw err
      showNotice.info(
        'profiles.modals.profileForm.feedback.notifications.creationRetry',
      )
      await write({
        ...item,
        option: { ...option, with_proxy: false, self_proxy: true },
      })
      if (editing && uid) await patchProfile(uid, { option: originalOptions })
      showNotice.success(
        'profiles.modals.profileForm.feedback.notifications.creationSuccess',
      )
    }
  }
  await mutate(save, {
    id: editing ? 'patch-profile' : 'create-profile',
    errorNotice: false,
  })
}
