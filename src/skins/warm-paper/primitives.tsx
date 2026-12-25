import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

const ICONS = {
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
    </>
  ),
  route: (
    <>
      <circle cx="5" cy="5.5" r="2.2" />
      <circle cx="19" cy="18.5" r="2.2" />
      <path d="M7.2 5.5H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h7.8" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3.5 8.5 4.4L12 12.3 3.5 7.9 12 3.5Z" />
      <path d="m3.5 12.1 8.5 4.4 8.5-4.4" />
      <path d="m3.5 16.3 8.5 4.4 8.5-4.4" />
    </>
  ),
  activity: <path d="M3 12h4.2l2.4-6.2 4.8 12.4 2.4-6.2H21" />,
  branch: (
    <>
      <circle cx="6.5" cy="5.5" r="2.2" />
      <circle cx="6.5" cy="18.5" r="2.2" />
      <circle cx="17.5" cy="7.5" r="2.2" />
      <path d="M6.5 7.7v8.6M17.5 9.7c0 3.6-3.2 4.8-6.5 4.8H6.5" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="m7.5 9 3 3-3 3M13 15h3.5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.2 5 6v5.4c0 4.5 3 8 7 9.4 4-1.4 7-4.9 7-9.4V6l-7-2.8Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.2-4.9L4 8" />
      <path d="M4 3.5V8h4.5" />
      <path d="M4 13a8 8 0 0 0 14.2 4.9L20 16" />
      <path d="M20 20.5V16h-4.5" />
    </>
  ),
  restart: (
    <>
      <path d="M4 11a8 8 0 1 1 2.3 6.1" />
      <path d="M4 4.5V11h6.5" />
    </>
  ),
  'chevron-right': <path d="m9 5 7 7-7 7" />,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  'panel-left': (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="3" />
      <path d="M9.5 4v16" />
    </>
  ),
  bolt: <path d="M13 2.8 4.5 13.5H12l-1 7.7 8.5-10.7H12l1-7.7Z" />,
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 2.7 2.7L16.5 9" />
    </>
  ),
  alert: (
    <>
      <path d="M10.3 4.1 2.8 17.4A2 2 0 0 0 4.5 20.4h15a2 2 0 0 0 1.7-3L13.7 4.1a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4.5M12 17v.2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 13h9.4l.8-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  sort: <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />,
  play: <path d="M8 5.5v13l10-6.5-10-6.5Z" />,
  pause: <path d="M9 5.5v13M15 5.5v13" />,
  folder: (
    <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h4l2 2h6a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5v-10Z" />
  ),
  code: <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />,
  file: (
    <>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V3.5Z" />
      <path d="M14 3.5V8h4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5Z" />
    </>
  ),
  film: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="3" />
      <path d="M7.5 4v16M16.5 4v16M3.5 9h4M16.5 9h4M3.5 15h4M16.5 15h4" />
    </>
  ),
  tv: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
      <path d="m8.5 2.5 3.5 3 3.5-3" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V6l11-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  chat: (
    <path d="M20 12a7.5 7.5 0 0 1-7.5 7.5H5l-1.5-1V11A7.5 7.5 0 0 1 11 3.5h1.5A7.5 7.5 0 0 1 20 11v1Z" />
  ),
  server: (
    <>
      <rect x="4" y="4" width="16" height="6.5" rx="2" />
      <rect x="4" y="13.5" width="16" height="6.5" rx="2" />
      <path d="M8 7.2h.2M8 16.8h.2" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type WpIconName = keyof typeof ICONS

export const Icon = ({
  name,
  className,
}: {
  name: WpIconName
  className?: string
}) => (
  <svg
    className={className ? `icon ${className}` : 'icon'}
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    {ICONS[name]}
  </svg>
)

interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

interface SegmentedProps<T extends string> {
  value: T
  options: ReadonlyArray<SegmentedOption<T>>
  onChange: (value: T) => void
  label: string
  compact?: boolean
  className?: string
}

export const Segmented = <T extends string>({
  value,
  options,
  onChange,
  label,
  compact,
  className,
}: SegmentedProps<T>) => (
  <fieldset
    className={`segmented${compact ? ' seg-compact' : ''}${className ? ` ${className}` : ''}`}
    aria-label={label}
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        className="seg-btn"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
      >
        {option.label}
      </button>
    ))}
  </fieldset>
)

interface ModalProps {
  open: boolean
  title: string
  description?: ReactNode
  onClose: () => void
  size?: number
  children?: ReactNode
  footer?: ReactNode
}

export const Modal = ({
  open,
  title,
  description,
  onClose,
  size,
  children,
  footer,
}: ModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal()
        else dialog.setAttribute('open', '')
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="modal-card"
      aria-label={title}
      style={size ? { inlineSize: size } : undefined}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {open ? (
        <>
          <div className="modal-body">
            <h2 className="modal-title">{title}</h2>
            {description ? <p className="modal-desc">{description}</p> : null}
            {children}
          </div>
          {footer ? <div className="modal-footer">{footer}</div> : null}
        </>
      ) : null}
    </dialog>
  )
}

interface EmptyStateProps {
  icon: WpIconName
  title: string
  desc?: string
  action?: ReactNode
}

export const EmptyState = ({ icon, title, desc, action }: EmptyStateProps) => (
  <div className="empty-state">
    <div className="empty-icon">
      <Icon name={icon} />
    </div>
    <h2 className="empty-title">{title}</h2>
    {desc ? <p className="empty-desc">{desc}</p> : null}
    {action ? <div className="empty-action">{action}</div> : null}
  </div>
)

interface PageHeaderProps {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  style?: CSSProperties
}

export const PageHeader = ({
  title,
  subtitle,
  actions,
  className,
  style,
}: PageHeaderProps) => (
  <header
    className={className ? `page-header ${className}` : 'page-header'}
    style={style}
  >
    <div data-tauri-drag-region="true">
      <h1 className="page-title" data-tauri-drag-region="true">
        {title}
      </h1>
      {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
    </div>
    {actions ? <div className="header-actions">{actions}</div> : null}
  </header>
)
