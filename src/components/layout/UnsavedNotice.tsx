import { useEffect, useState } from 'react'
import { useData } from '../../store/DataContext'
import { AlertIcon } from '../icons'
import { Button } from '../ui/Button'

/** A save normally takes 2 to 3 seconds; past this, say so */
const LATE_MS = 10_000

/** Shown on every page while the user's changes can't be saved: right after a failed save, or when one takes too long. */
export function UnsavedNotice() {
  const { unsaved, syncStatus, saveNow } = useData()
  const waiting = unsaved !== null
  const failed = syncStatus === 'error'
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!waiting) return setLate(false)
    const timer = window.setTimeout(() => setLate(true), LATE_MS)
    return () => window.clearTimeout(timer)
  }, [waiting])
  // Stays up while a failed save is tried again, instead of blinking with every try
  useEffect(() => {
    if (waiting && failed) setLate(true)
  }, [waiting, failed])

  if (!unsaved || !late) return null

  return (
    <div role="status" className="mb-5 flex items-center gap-3 rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm">
      <AlertIcon className="h-4 w-4 shrink-0 text-warn-ink" />
      <p className="min-w-0 flex-1 text-ink-soft">
        <span className="font-semibold text-ink">Not saved to the cloud yet.</span>{' '}
        {unsaved.kept
          ? 'Your changes are kept on this device and save by themselves once the connection is back.'
          : "Keep this page open: this browser couldn't keep a copy of your changes."}
      </p>
      <Button size="sm" onClick={saveNow} className="shrink-0">
        Save now
      </Button>
    </div>
  )
}
