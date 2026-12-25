import { arrayMove } from '@dnd-kit/helpers'
import {
  DragDropProvider,
  PointerSensor,
  type DragEndEvent,
} from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react'
import { useTranslation } from 'react-i18next'

import type { ModalProps } from './native-modal'
import type {
  SkinConnectionColumnId,
  SkinConnectionColumnItem,
} from './use-connection-columns'

const columnPointerSensor = PointerSensor.configure({
  activationConstraints: () => undefined,
})

export function SkinConnectionColumnsModal({
  Modal,
  open,
  columns,
  onToggle,
  onOrderChange,
  onReset,
  onClose,
}: {
  Modal: ComponentType<ModalProps>
  open: boolean
  columns: SkinConnectionColumnItem[]
  onToggle: (id: SkinConnectionColumnId, visible: boolean) => void
  onOrderChange: (order: string[]) => void
  onReset: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const visibleCount = useMemo(
    () => columns.filter((column) => column.visible).length,
    [columns],
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { operation, canceled } = event
      const { source, target } = operation
      if (canceled || !target || !isSortable(source)) return

      const order = columns.map((column) => column.id)
      const { index: newIndex, initialIndex: oldIndex } = source.sortable
      if (
        oldIndex < 0 ||
        newIndex < 0 ||
        oldIndex >= order.length ||
        newIndex >= order.length ||
        oldIndex === newIndex
      ) {
        return
      }

      onOrderChange(arrayMove(order, oldIndex, newIndex))
    },
    [columns, onOrderChange],
  )

  return (
    <Modal
      open={open}
      size={380}
      title={t('connections.components.columnManager.title')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="skin-button" onClick={onReset}>
            {t('shared.actions.resetToDefault')}
          </button>
          <button
            type="button"
            className="skin-button primary"
            onClick={onClose}
          >
            {t('shared.actions.close')}
          </button>
        </>
      }
    >
      <DragDropProvider
        sensors={[columnPointerSensor]}
        onDragEnd={handleDragEnd}
      >
        <ul className="skin-column-list">
          {columns.map((column, index) => (
            <SkinColumnRow
              key={column.id}
              column={column}
              index={index}
              dragHandleLabel={t(
                'connections.components.columnManager.dragHandle',
              )}
              disableToggle={column.visible && visibleCount <= 1}
              onToggle={onToggle}
            />
          ))}
        </ul>
      </DragDropProvider>
    </Modal>
  )
}

function SkinColumnRow({
  column,
  index,
  dragHandleLabel,
  disableToggle,
  onToggle,
}: {
  column: SkinConnectionColumnItem
  index: number
  dragHandleLabel: string
  disableToggle: boolean
  onToggle: (id: SkinConnectionColumnId, visible: boolean) => void
}) {
  const [element, setElement] = useState<Element | null>(null)
  const handleRef = useRef<HTMLButtonElement | null>(null)
  const { isDragging } = useSortable({
    id: column.id,
    index,
    element,
    handle: handleRef,
  })

  return (
    <li
      ref={setElement}
      className={`skin-column-row${isDragging ? ' dragging' : ''}`}
    >
      <input
        type="checkbox"
        className="skin-column-check"
        checked={column.visible}
        disabled={disableToggle}
        onChange={(event) => onToggle(column.id, event.target.checked)}
      />
      <span className="skin-column-label">{column.label}</span>
      <button
        type="button"
        className="skin-column-handle"
        ref={handleRef}
        aria-label={dragHandleLabel}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle cx="9" cy="6" r="1.6" />
          <circle cx="15" cy="6" r="1.6" />
          <circle cx="9" cy="12" r="1.6" />
          <circle cx="15" cy="12" r="1.6" />
          <circle cx="9" cy="18" r="1.6" />
          <circle cx="15" cy="18" r="1.6" />
        </svg>
      </button>
    </li>
  )
}
