import { Modal } from '../../components/ui/Modal'
import { FlameBuddy, Sticker } from './StreakArt'
import { MILESTONES, nextMilestone, type StickerId } from './streak'

/** Every streak sticker: earned ones in colour with the day they were earned, the rest locked. */
export function StickerBook({
  open,
  onClose,
  streak,
  best,
  today,
  earned,
}: {
  open: boolean
  onClose: () => void
  streak: number
  best: number
  /** Today is already logged */
  today: boolean
  earned: Partial<Record<StickerId, string>>
}) {
  const next = nextMilestone(streak)
  const count = MILESTONES.filter((m) => earned[m.id]).length
  return (
    <Modal open={open} onClose={onClose} title="Sticker book" description={`${count} of ${MILESTONES.length} collected. Stickers stay yours, even if a streak ends.`} size="sm">
      <div className="space-y-5">
        <div className="flex items-center gap-4 rounded-2xl bg-flame-soft px-4 py-3">
          <FlameBuddy className={`h-14 w-12 shrink-0 ${today ? 'animate-flame-bob' : ''}`} awake={today} />
          <div className="min-w-0">
            <p className="font-display text-2xl font-extrabold text-flame-ink tnum">
              {streak} <span className="text-base">{streak === 1 ? 'day' : 'days'} in a row</span>
            </p>
            <p className="text-xs text-ink-muted">
              {next ? `${next.days - streak} more to ${next.name}` : 'Every sticker collected'} · Best {best}
            </p>
          </div>
        </div>

        <ul className="grid grid-cols-4 gap-x-1 gap-y-4">
          {MILESTONES.map((m) => {
            const on = earned[m.id]
            return (
              <li key={m.id} className="flex flex-col items-center text-center">
                <Sticker milestone={m} locked={!on} />
                <span className={`mt-2 text-xs font-semibold ${on ? 'text-ink' : 'text-ink-faint'}`}>{on ? m.name : m.label}</span>
                <span className="text-2xs text-ink-muted">{on ? m.label : 'in a row'}</span>
              </li>
            )
          })}
        </ul>
        <p className="text-center text-xs text-ink-muted">A day counts when you log anything, or mark it as a no-spend day.</p>
      </div>
    </Modal>
  )
}
