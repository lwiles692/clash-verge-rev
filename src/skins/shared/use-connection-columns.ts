import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useLocalStorage } from '@/hooks/use-local-storage'
import type { TranslationKey } from '@/types/generated/i18n-keys'

type SkinConnectionColumnCoreId =
  | 'host'
  | 'chains'
  | 'network'
  | 'type'
  | 'upload'
  | 'download'
  | 'ulSpeed'
  | 'dlSpeed'
  | 'rate'
  | 'total'
  | 'rule'
  | 'process'
  | 'duration'
  | 'source'
  | 'destination'
  | 'status'

export type SkinConnectionColumnId =
  | SkinConnectionColumnCoreId
  | (string & Record<never, never>)

export interface SkinConnectionColumn {
  id: SkinConnectionColumnId
  labelKey?: TranslationKey
  label?: string
  defaultVisible: boolean
  width?: number
  minWidth?: number
  align?: 'left' | 'right'
  sortable?: boolean
}

export interface SkinConnectionColumnItem extends SkinConnectionColumn {
  label: string
  visible: boolean
  effectiveWidth: number
}

export type ColumnVisibility = Readonly<Record<string, boolean>>
export type ColumnWidths = Readonly<Record<string, number>>

const MIN_COLUMN_WIDTH = 60
const DEFAULT_COLUMN_WIDTH = 120

const EMPTY_VISIBILITY: ColumnVisibility = {}
const EMPTY_ORDER: string[] = []
const EMPTY_WIDTHS: ColumnWidths = {}

const parseVisibility = (value: string): ColumnVisibility => {
  const parsed = JSON.parse(value)
  return parsed && typeof parsed === 'object' ? parsed : EMPTY_VISIBILITY
}

const parseOrder = (value: string): string[] => {
  const parsed = JSON.parse(value)
  return Array.isArray(parsed) ? parsed : EMPTY_ORDER
}

const parseWidths = (value: string): ColumnWidths => {
  const parsed = JSON.parse(value)
  return parsed && typeof parsed === 'object' ? parsed : EMPTY_WIDTHS
}

export const clampColumnWidth = (
  column: SkinConnectionColumn | undefined,
  width: number,
): number => Math.max(column?.minWidth ?? MIN_COLUMN_WIDTH, Math.round(width))

export const resolveColumnWidth = (
  column: SkinConnectionColumn,
  storedWidth: number | undefined,
): number =>
  storedWidth ?? column.width ?? column.minWidth ?? DEFAULT_COLUMN_WIDTH

export const resetColumnPreferences = () => ({
  visibility: EMPTY_VISIBILITY,
  order: EMPTY_ORDER,
  widths: EMPTY_WIDTHS,
})

export const reconcileColumnOrder = (
  storedOrder: readonly string[],
  allIds: readonly string[],
): string[] => {
  const known = new Set(allIds)
  const seen = new Set<string>()
  const filtered = storedOrder.filter((id) => {
    if (!known.has(id) || seen.has(id)) return false
    seen.add(id)
    return true
  })
  const missing = allIds.filter((id) => !seen.has(id))
  return [...filtered, ...missing]
}

export const toggleColumnVisibility = (
  visibility: ColumnVisibility,
  allColumns: readonly SkinConnectionColumn[],
  id: SkinConnectionColumnId,
  visible: boolean,
): ColumnVisibility => {
  const next = { ...visibility, [id]: visible }
  const visibleCount = allColumns.filter(
    (column) => next[column.id] ?? column.defaultVisible,
  ).length
  return visibleCount > 0 ? next : visibility
}

export function useConnectionColumns({
  storageKey,
  allColumns,
  defaultOrder,
}: {
  storageKey: string
  allColumns: readonly SkinConnectionColumn[]
  defaultOrder?: readonly SkinConnectionColumnId[]
}) {
  const { t } = useTranslation()
  const [visibility, setVisibility] = useLocalStorage<ColumnVisibility>(
    `${storageKey}-visibility`,
    EMPTY_VISIBILITY,
    parseVisibility,
  )
  const [storedOrder, setStoredOrder] = useLocalStorage<string[]>(
    `${storageKey}-order`,
    EMPTY_ORDER,
    parseOrder,
  )
  const [columnWidths, setColumnWidths] = useLocalStorage<ColumnWidths>(
    `${storageKey}-widths`,
    EMPTY_WIDTHS,
    parseWidths,
  )

  const baseOrder = useMemo(() => {
    const ids = allColumns.map((column) => column.id)
    return defaultOrder ? reconcileColumnOrder(defaultOrder, ids) : ids
  }, [allColumns, defaultOrder])

  const columns = useMemo<SkinConnectionColumnItem[]>(() => {
    const byId = new Map(allColumns.map((column) => [column.id, column]))
    return reconcileColumnOrder(storedOrder, baseOrder)
      .map((id) => byId.get(id as SkinConnectionColumnId))
      .filter((column): column is SkinConnectionColumn => column !== undefined)
      .map((column) => ({
        ...column,
        label: column.labelKey
          ? t(column.labelKey)
          : (column.label ?? column.id),
        visible: visibility[column.id] ?? column.defaultVisible,
        effectiveWidth: resolveColumnWidth(column, columnWidths[column.id]),
      }))
  }, [allColumns, baseOrder, columnWidths, storedOrder, t, visibility])

  const visibleColumns = useMemo(
    () => columns.filter((column) => column.visible),
    [columns],
  )

  const toggleVisibility = useCallback(
    (id: SkinConnectionColumnId, visible: boolean) => {
      setVisibility((prev) =>
        toggleColumnVisibility(prev, allColumns, id, visible),
      )
    },
    [allColumns, setVisibility],
  )

  const setOrder = useCallback(
    (order: readonly string[]) => {
      setStoredOrder(reconcileColumnOrder(order, baseOrder))
    },
    [baseOrder, setStoredOrder],
  )

  const setColumnWidth = useCallback(
    (id: SkinConnectionColumnId, width: number) => {
      const column = allColumns.find((item) => item.id === id)
      if (!column) return
      setColumnWidths((prev) => ({
        ...prev,
        [id]: clampColumnWidth(column, width),
      }))
    },
    [allColumns, setColumnWidths],
  )

  const reset = useCallback(() => {
    const cleared = resetColumnPreferences()
    setVisibility(cleared.visibility)
    setStoredOrder(cleared.order)
    setColumnWidths(cleared.widths)
  }, [setColumnWidths, setStoredOrder, setVisibility])

  return {
    columns,
    visibleColumns,
    columnWidths,
    toggleVisibility,
    setOrder,
    setColumnWidth,
    reset,
  }
}
