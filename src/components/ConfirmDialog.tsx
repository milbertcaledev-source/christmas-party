import { useEffect, useRef } from 'react'
import './confirm-dialog.css'

/**
 * The admin's own confirmation card, so replacing a list or throwing pairings
 * away never drops back to the browser's built-in confirm window.
 */

export type ConfirmDialogProps = {
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  // Escape and the backdrop always call the latest handler, without making the
  // effect below re-run (and steal focus) on every parent render.
  const cancel = useRef(onCancel)

  useEffect(() => {
    cancel.current = onCancel
  }, [onCancel])

  useEffect(() => {
    cancelRef.current?.focus()

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancel.current()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      className="confirm-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="confirm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="confirm-gem" aria-hidden="true">
          ✦
        </span>
        <h2 className="confirm-title" id="confirm-title">
          {title}
        </h2>
        <p className="confirm-message" id="confirm-message">
          {message}
        </p>

        <div className="confirm-actions">
          <button
            ref={cancelRef}
            type="button"
            className="confirm-button"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'confirm-button is-danger' : 'confirm-button is-primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
