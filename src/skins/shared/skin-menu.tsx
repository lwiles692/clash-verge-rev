import { useLayoutEffect, useRef, type ReactNode } from 'react'

export function SkinMenu({
  below = false,
  position,
  close,
  children,
}: {
  below?: boolean
  position: { x: number; y: number; anchor?: HTMLElement }
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current
    if (!panel) return
    const { x, y, anchor } = position
    let top = y
    if (below && anchor) {
      const above = anchor.getBoundingClientRect().top - 12
      const remaining = window.innerHeight - y - 8
      const flip = remaining < panel.offsetHeight && above > remaining
      const minimum = Math.min(144, window.innerHeight - 16)
      panel.style.maxHeight = Math.max(minimum, flip ? above : remaining) + 'px'
      if (flip) top = above + 8 - panel.offsetHeight
    }
    const width = panel.offsetWidth
    const height = panel.offsetHeight
    let left = x
    if (anchor && !below && y + height > window.innerHeight - 8) {
      const rect = anchor.getBoundingClientRect()
      top = rect.top - height - 4
      if (top < 8) {
        if (rect.right + width + 12 <= window.innerWidth) left = rect.right + 4
        else if (rect.left >= width + 12) left = rect.left - width - 4
        top = rect.top
      }
    }
    panel.style.left =
      Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px'
    panel.style.top =
      Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px'
    const first = panel.querySelector<HTMLButtonElement>('button:enabled')
    ;(first ?? panel).focus({ preventScroll: true })
    const outside = (event: Event) => {
      if (
        event.type === 'pointerdown' &&
        anchor?.contains(event.target as Node)
      ) {
        event.preventDefault()
        return
      }
      if (!panel.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('scroll', outside, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('scroll', outside, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [position, close, below])
  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      className="skin-menu"
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          close()
          position.anchor?.focus()
          return
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const buttons = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>(
              'button:enabled',
            ),
          )
          const i = buttons.findIndex((b) => b === document.activeElement)
          buttons[
            (i + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) %
              buttons.length
          ]?.focus()
        }
      }}
    >
      {children}
    </div>
  )
}
