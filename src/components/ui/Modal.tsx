import { useEffect, useRef, type ReactNode } from 'react'
import { CloseIcon } from '../icons'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /**
   * Pressing Enter in a text field presses the footer's primary action
   * (the button marked `data-modal-submit`, else the last enabled footer button).
   */
  enterToSubmit?: boolean
  /** Keep the title for screen readers only, when the body draws its own big heading (the streak popup) */
  titleHidden?: boolean
}

/** Open modals, innermost last: only the top one answers keys, and the page scrolls again once all close. */
const openStack: string[] = []

const SIZE_CLASSES = {
  sm: 'sm:max-w-[400px]',
  md: 'sm:max-w-[460px]',
  lg: 'sm:max-w-[620px]',
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md', enterToSubmit = true, titleHidden = false }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  const enterToSubmitRef = useRef(enterToSubmit)
  enterToSubmitRef.current = enterToSubmit
  const titleId = useRef(`modal-title-${Math.random().toString(36).substring(2, 9)}`).current
  const descId = useRef(`modal-desc-${Math.random().toString(36).substring(2, 9)}`).current

  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusableSelector = [
      'a[href]',
      'button:not([disabled])',
      'textarea:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',')

    const focusFirstElement = () => {
      // A control can ask for first focus (e.g. the picked option in a picker sheet)
      const preferred = dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]')
      if (preferred) {
        preferred.focus()
        return
      }
      // A field with autoFocus already has it: keep it there, so typing and Enter work right away
      if (document.activeElement instanceof HTMLInputElement && dialogRef.current?.contains(document.activeElement)) return
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector)
      if (focusable && focusable.length > 0) {
        focusable[0].focus()
      } else {
        dialogRef.current?.focus()
      }
    }

    const onKey = (e: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== titleId) return
      if (e.key === 'Escape') {
        onCloseRef.current()
        return
      }

      if (e.key === 'Enter' && enterToSubmitRef.current && !e.isComposing && !e.defaultPrevented) {
        const target = e.target
        const textTypes = ['text', 'number', 'email', 'search', 'tel', 'url', 'password', 'date', 'time']
        if (
          target instanceof HTMLInputElement &&
          textTypes.includes(target.type) &&
          dialogRef.current?.contains(target)
        ) {
          const buttons = Array.from(footerRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])
          const submit = buttons.find((b) => b.hasAttribute('data-modal-submit')) ?? buttons[buttons.length - 1]
          if (submit) {
            e.preventDefault()
            submit.click()
          }
        }
        return
      }

      if (e.key !== 'Tab') return

      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
      ).filter((el) => el.offsetParent !== null)

      if (focusable.length === 0) {
        e.preventDefault()
        dialogRef.current?.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    openStack.push(titleId)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    window.requestAnimationFrame(focusFirstElement)

    return () => {
      document.removeEventListener('keydown', onKey)
      openStack.splice(openStack.indexOf(titleId), 1)
      if (openStack.length === 0) document.body.style.overflow = ''
      previouslyFocused?.focus()
    }
  }, [open, titleId])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-ink/35 dark:bg-black/60 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-[var(--shadow-lift)] sm:rounded-[28px] sm:max-h-[85dvh] animate-sheet-up ${SIZE_CLASSES[size]}`}
      >
        <div className={`flex shrink-0 items-start justify-between gap-4 px-6 pb-2.5 pt-6 ${titleHidden ? 'absolute right-0 top-0 z-10' : ''}`}>
          <div className={titleHidden ? 'sr-only' : undefined}>
            <h2 id={titleId} className="font-display text-xl font-extrabold tracking-tight text-ink">{title}</h2>
            {description && <p id={descId} className="mt-0.5 text-sm text-ink-muted">{description}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-muted text-ink-soft transition-colors hover:bg-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pt-1 pb-3">
          {children}
          {/* No footer: leave room above the home indicator instead */}
          {!footer && <div aria-hidden style={{ height: 'max(2rem, calc(0.75rem + env(safe-area-inset-bottom, 0px)))' }} />}
        </div>
        {footer && (
          <div
            ref={footerRef}
            className="shrink-0 border-t border-line bg-surface px-6 pt-3"
            style={{ paddingBottom: 'max(1rem, calc(0.75rem + env(safe-area-inset-bottom, 0px)))' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

