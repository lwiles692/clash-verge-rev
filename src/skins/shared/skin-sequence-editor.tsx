import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { VirtualList } from '@/components/base/virtual-list'
import { useGroupedItems } from '@/components/profile/grouped-items'
import { useSequenceDraft } from '@/components/profile/use-sequence-draft'
import { errorDetail } from '@/services/notice-service'

import {
  loadSequenceData,
  nameOf,
  normalizeSequence,
  type Entry,
  type SequenceData,
  type SequenceKind,
} from './sequence-data'
import { SequenceForm } from './sequence-form'
import { EditorModal, SkinCode, type EditorProps } from './skin-document'

export function SkinSequenceEditor({
  kind,
  item,
  ...props
}: EditorProps & { kind: SequenceKind; item: IProfileItem }) {
  const { t } = useTranslation()
  const categories: Record<string, string> = {
    prepend: t('skin.helpers.categories.prepend'),
    append: t('skin.helpers.categories.append'),
    original: t('skin.helpers.categories.original'),
  }
  const draft = useSequenceDraft<Entry>(
    props.uid,
    normalizeSequence,
    props.onClose,
  )
  const [data, setData] = useState<SequenceData>()
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    let cancelled = false
    loadSequenceData(item, kind)
      .then((value) => {
        if (!cancelled) setData(value)
      })
      .catch((err) => {
        if (!cancelled) setError(errorDetail(err))
      })
    return () => {
      cancelled = true
    }
  }, [item, kind])
  const {
    prependSeq,
    appendSeq,
    deleteSeq,
    setPrependSeq,
    setAppendSeq,
    setDeleteSeq,
  } = draft
  const matches = useCallback(
    (entry: Entry) =>
      nameOf(entry).toLowerCase().includes(search.toLowerCase()),
    [search],
  )
  const rows = useGroupedItems(
    prependSeq,
    data?.original ?? [],
    appendSeq,
    matches,
  )
  const deleted = new Set(deleteSeq)
  const existing = new Set([...prependSeq, ...appendSeq].map(nameOf))
  if (kind === 'groups')
    for (const entry of data?.original ?? [])
      if (!deleted.has(nameOf(entry))) existing.add(nameOf(entry))
  return (
    <EditorModal
      {...props}
      prev={draft.prevData}
      getText={draft.getDraftText}
      actions={
        <button
          className="skin-button"
          disabled={!draft.ready}
          onClick={draft.handleVisualizationToggle}
        >
          {t(
            draft.visualization
              ? 'shared.editorModes.advanced'
              : 'shared.editorModes.visualization',
          )}
        </button>
      }
    >
      {!draft.visualization ? (
        <SkinCode
          path={kind + ':' + props.uid + '.yaml'}
          value={draft.currData}
          onChange={draft.setCurrData}
        />
      ) : data ? (
        <div className="skin-sequence">
          <SequenceForm
            kind={kind}
            data={data}
            existing={existing}
            onAdd={(side, values) => {
              const add = side === 'prepend' ? setPrependSeq : setAppendSeq
              add((prev) => [
                ...prev,
                ...values.filter((entry) => !existing.has(nameOf(entry))),
              ])
            }}
          />
          <div className="skin-stack">
            <label className="skin-field">
              <input
                type="search"
                aria-label={t('shared.placeholders.filter')}
                placeholder={t('shared.placeholders.filter')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <VirtualList
              style={{ height: 'min(52dvh,500px)' }}
              count={rows.length}
              estimateSize={48}
              getItemKey={(index) => rows[index].id}
              renderItem={(index) => {
                const row = rows[index]
                const name = nameOf(row.item)
                const original = row.category === 'original'
                const removed = original && deleted.has(name)
                return (
                  <div className="skin-sequence-row">
                    <small className="skin-hint">
                      {categories[row.category] ?? row.category}
                    </small>
                    <span
                      style={{
                        flex: 1,
                        textDecoration: removed ? 'line-through' : undefined,
                      }}
                    >
                      {name}
                    </span>
                    <button
                      className="skin-button"
                      onClick={() => {
                        if (original)
                          setDeleteSeq((prev) =>
                            removed
                              ? prev.filter((value) => value !== name)
                              : [...prev, name],
                          )
                        else {
                          const remove =
                            row.category === 'prepend'
                              ? setPrependSeq
                              : setAppendSeq
                          remove((prev) =>
                            prev.filter((_, i) => i !== row.index),
                          )
                        }
                      }}
                    >
                      {removed
                        ? '↶ ' + t('shared.actions.resetToDefault')
                        : t('shared.actions.delete')}
                    </button>
                  </div>
                )
              }}
            />
          </div>
        </div>
      ) : error ? (
        <div className="skin-error">{error}</div>
      ) : (
        t('shared.statuses.loading')
      )}
    </EditorModal>
  )
}
