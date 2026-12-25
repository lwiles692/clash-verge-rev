import { useEffect, useRef, type ReactNode } from 'react'
import './native-modal.css'
export interface ModalProps {
  open: boolean
  title: string
  description?: ReactNode
  onClose: () => void
  size?: number
  children?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
}

export const NativeModal = ({
  className,
  actions,
  open,
  title,
  description,
  onClose,
  size,
  children,
  footer,
}: ModalProps & { className: string }) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const backdropPressRef = useRef(false)

  useEffect(() => {
    backdropPressRef.current = false
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal()
        else dialog.setAttribute('open', '')
        if (!dialog.querySelector('[autofocus]')) {
          dialog.focus({ preventScroll: true })
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
    return () => {
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close()
        else dialog.removeAttribute('open')
      }
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      className={className}
      aria-label={title}
      style={size ? { inlineSize: size } : undefined}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        const startedOnBackdrop = backdropPressRef.current
        backdropPressRef.current = false
        if (startedOnBackdrop && event.target === event.currentTarget) onClose()
      }}
    >
      {open ? (
        <>
          <header className="modal-head">
            <h2 className="modal-title">{title}</h2>
            {actions}
          </header>
          <div className="modal-body">
            {description ? <p className="modal-desc">{description}</p> : null}
            {children}
          </div>
          {footer ? <div className="modal-footer">{footer}</div> : null}
        </>
      ) : null}
    </dialog>
  )
}
