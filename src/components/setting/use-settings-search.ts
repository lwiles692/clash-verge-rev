import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import getSystem from '@/utils/get-system'

import { searchSettings, type SettingEntry } from './settings-catalog'
import type { SearchDialog } from './settings-search-context'

const OS = getSystem()
const dialogSelector = '[role="dialog"], dialog[open]'

export function useSettingsSearch(
  scrollerSelector: string,
  revealSection?: (section: SettingEntry['section']) => void,
) {
  const { t } = useTranslation()
  const [registry] = useState(() => new Set<SearchDialog>())
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [showPage, setShowPage] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const originalScrollRef = useRef(0)
  const resultScrollRef = useRef(0)
  const cancelLocateRef = useRef<() => void>(() => {})
  const results = useMemo(
    () =>
      searchSettings(
        query,
        OS,
        (key) => t(key),
        (key) => t(key, { lng: 'en' }),
      ),
    [query, t],
  )
  const searching = !!query.trim()
  const scroller = () => rootRef.current?.querySelector(scrollerSelector)
  const restoreResults = () => {
    cancelLocateRef.current()
    setShowPage(false)
    requestAnimationFrame(() => {
      scroller()?.scrollTo({ top: resultScrollRef.current })
      inputRef.current?.focus()
    })
  }
  const changeQuery = (value: string) => {
    cancelLocateRef.current()
    if (!searching && value.trim())
      originalScrollRef.current = scroller()?.scrollTop ?? 0
    setQuery(value)
    setSelected(0)
    setShowPage(false)
    resultScrollRef.current = 0
    requestAnimationFrame(() =>
      scroller()?.scrollTo({
        top: value.trim() ? 0 : originalScrollRef.current,
      }),
    )
  }
  const pendingDialogRef = useRef<string | undefined>(undefined)
  const openDialog = (id: string) => {
    const handles = [...registry].filter((handle) => handle.id === id)
    const handle = handles.find((handle) => handle.isOpen) ?? handles[0]
    handle?.open()
    return !!handle
  }
  useEffect(() => {
    const pending = pendingDialogRef.current
    if (pending && openDialog(pending)) pendingDialogRef.current = undefined
  })
  const locate = (entry: SettingEntry) => {
    cancelLocateRef.current()
    if (!showPage) resultScrollRef.current = scroller()?.scrollTop ?? 0
    const targetSelector = `[data-setting-target="${entry.target ?? entry.id}"]`
    if (entry.dialog) {
      if (!openDialog(entry.dialog) && revealSection) {
        pendingDialogRef.current = entry.dialog
        revealSection(entry.section)
      }
    } else {
      if (!rootRef.current?.querySelector(targetSelector))
        revealSection?.(entry.section)
      setShowPage(true)
    }
    let highlighted: HTMLElement | null = null
    let stopped = false
    let sawScope = false
    let temporaryTabIndex = false
    const cleanup = () => {
      stopped = true
      pendingDialogRef.current = undefined
      observer.disconnect()
      clearTimeout(timeout)
      highlighted?.removeAttribute('data-search-highlight')
      if (temporaryTabIndex) highlighted?.removeAttribute('tabindex')
    }
    const find = (timedOut = false) => {
      if (stopped) return
      const marker = entry.dialog
        ? [
            ...document.querySelectorAll(
              `[data-settings-dialog="${entry.dialog}"]`,
            ),
          ].find(
            (marker) => marker.closest(dialogSelector)?.getClientRects().length,
          )
        : rootRef.current
      const scope = entry.dialog ? marker?.closest(dialogSelector) : marker
      if (!scope) {
        if (sawScope) {
          cleanup()
          inputRef.current?.focus()
        }
        return
      }
      if (highlighted) return
      sawScope = true
      const pending = marker?.getAttribute('data-search-ready') === 'false'
      if (pending && !timedOut) return
      let target = pending
        ? (scope.querySelector<HTMLElement>('[data-settings-loading]') ??
          (marker instanceof HTMLElement ? marker : null))
        : scope.querySelector<HTMLElement>(targetSelector)
      const fields = target
        ? [
            ...target.querySelectorAll<HTMLElement>(
              'input,textarea,select,[role="combobox"]',
            ),
          ]
        : []
      const disabled =
        target?.matches(':disabled,[aria-disabled="true"]') ||
        (fields.length > 0 &&
          fields.every((field) =>
            field.matches(':disabled,[aria-disabled="true"]'),
          ))
      let fallback = pending
      if (!target || !target.getClientRects().length || disabled) {
        const fallbackId = disabled
          ? (entry.prerequisite ?? entry.fallback)
          : entry.fallback
        if (fallbackId) {
          target = scope.querySelector<HTMLElement>(
            `[data-setting-target="${fallbackId}"]`,
          )
          fallback = !disabled || !entry.prerequisite
        }
      }
      if (!target || !target.getClientRects().length) return
      highlighted = target
      target.setAttribute('data-search-highlight', 'true')
      target.scrollIntoView({ block: 'center' })
      const targetFocusable = target.matches(
        'button,input,textarea,select,a[href],[tabindex]',
      )
      const control =
        !fallback && !targetFocusable
          ? [
              ...target.querySelectorAll<HTMLElement>(
                'input:not(:disabled),textarea:not(:disabled),button:not(:disabled),[role="combobox"],a[href]',
              ),
            ].find(
              (element) =>
                element.getClientRects().length &&
                element.getAttribute('aria-disabled') !== 'true',
            )
          : null
      temporaryTabIndex = !control && !targetFocusable
      if (temporaryTabIndex) target.tabIndex = -1
      ;(control ?? target).focus({ preventScroll: true })
    }
    const observer = new MutationObserver(() => find())
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'data-search-ready', 'disabled'],
    })
    const timeout = setTimeout(() => {
      if (!highlighted) {
        find(true)
        if (!highlighted) cleanup()
      }
    }, 5000)
    cancelLocateRef.current = cleanup
    requestAnimationFrame(() => find())
  }
  useEffect(() => () => cancelLocateRef.current(), [])
  const moveSelection = (
    from: number,
    direction: number,
    focusResult = false,
  ) => {
    const next = (from + direction + results.length) % results.length
    setSelected(next)
    const target = rootRef.current?.querySelector<HTMLElement>(
      `[data-search-result="${next}"]`,
    )
    if (focusResult) target?.focus()
    target?.scrollIntoView({ block: 'nearest' })
  }
  const onInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (showPage) restoreResults()
      else changeQuery('')
    }
    if (e.key === 'Enter' && results[selected]) {
      e.preventDefault()
      locate(results[selected])
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length) {
      e.preventDefault()
      moveSelection(selected, e.key === 'ArrowDown' ? 1 : -1)
    }
  }
  const resultProps = (entry: SettingEntry, index: number) => ({
    'data-search-result': index,
    onFocus: () => setSelected(index),
    onClick: () => {
      setSelected(index)
      locate(entry)
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        moveSelection(index, e.key === 'ArrowDown' ? 1 : -1, true)
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    },
  })
  const onRootKeyDown = (e: KeyboardEvent) => {
    if (
      e.key === 'Escape' &&
      showPage &&
      !(e.target as HTMLElement).closest(dialogSelector)
    ) {
      e.stopPropagation()
      if (!e.defaultPrevented) restoreResults()
    }
  }
  return {
    registry,
    rootRef,
    inputRef,
    query,
    changeQuery,
    selected,
    showPage,
    searching,
    restoreResults,
    results,
    onInputKeyDown,
    onRootKeyDown,
    resultProps,
  }
}
