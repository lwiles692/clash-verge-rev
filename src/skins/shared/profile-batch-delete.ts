export type BatchDeleteOutcome = 'deleted' | 'protected' | 'failed'

export interface BatchDeleteOptions {
  uids: readonly string[]
  isProtected: (uid: string) => boolean | Promise<boolean>
  deleteOne: (uid: string) => Promise<BatchDeleteOutcome>
}

export interface BatchDeleteResult {
  deleted: string[]
  skipped: string[]
  failed: boolean
  error?: unknown
}

export const PROFILE_DELETE_PROTECTED_CODE = 'PROFILE_DELETE_PROTECTED'

export const isProfileDeleteProtectedError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: unknown }).code === PROFILE_DELETE_PROTECTED_CODE

export const deleteProfilesSequentially = async ({
  uids,
  isProtected,
  deleteOne,
}: BatchDeleteOptions): Promise<BatchDeleteResult> => {
  const deleted: string[] = []
  const skipped: string[] = []
  let failed = false
  let error: unknown

  for (const uid of uids) {
    if (!uid) continue
    try {
      if (await isProtected(uid)) {
        skipped.push(uid)
        continue
      }
      const outcome = await deleteOne(uid)
      if (outcome === 'deleted') {
        deleted.push(uid)
        continue
      }
      if (outcome === 'protected') {
        skipped.push(uid)
        continue
      }
      failed = true
      break
    } catch (err) {
      failed = true
      error = err
      break
    }
  }

  return { deleted, skipped, failed, error }
}
