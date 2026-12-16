/**
 * Compact card label for one-tap chips: the first word of the name plus the
 * last four digits ("ttb So Smart" + 9452 ➜ "ttb ··9452").
 * Without last4 the short name can't tell two cards of one bank apart, so the
 * full name is kept.
 */
export function cardChipLabel(card: { name: string; last4?: string }): string {
  const name = card.name.trim()
  const last4 = card.last4?.trim()
  if (!last4) return name
  const short = name.split(/\s+/)[0] || name
  return short ? `${short} ··${last4}` : `··${last4}`
}
