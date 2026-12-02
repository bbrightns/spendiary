import type { SpendTxnType } from '../../lib/types'

/** An example note for each built-in category, so the hint fits what is being logged */
const BY_ID: Record<string, string> = {
  food: 'Pad kra pao with egg',
  drinks: 'Brown sugar milk tea',
  desserts: 'Mango sticky rice',
  transport: 'Grab to the office',
  shopping: 'New running shoes',
  bills: 'Electricity bill',
  housing: 'Condo rent',
  health: 'Dentist check-up',
  fun: 'Movie tickets',
  family: 'Groceries for Mom',
  other: 'Haircut',
  salary: 'November salary',
  bonus: 'Year-end bonus',
  side: 'Freelance logo design',
  interest: 'Savings account interest',
  gift_in: 'Birthday money',
  other_in: 'Sold an old phone',
  dividend: 'SCB dividend',
}

/** Categories people often add themselves, matched by name */
const BY_LABEL: Record<string, string> = {
  subscription: 'Netflix',
  subscriptions: 'Netflix',
  cashback: 'Credit card cashback',
  return: 'Returned a shirt',
  refund: 'Refund for a cancelled order',
  travel: 'Hotel in Chiang Mai',
  pets: 'Cat food',
  education: 'Online course',
  insurance: 'Health insurance',
}

const BY_TYPE: Record<SpendTxnType, string> = {
  expense: 'Brown sugar milk tea',
  income: 'November salary',
  transfer: 'Move to savings',
}

/** The note field's example text for this kind of entry and category */
export function notePlaceholder(
  type: SpendTxnType,
  category?: { id: string; label: string },
  paidBack = false,
): string {
  if (type === 'transfer') return BY_TYPE.transfer
  if (paidBack) return 'Friend paid back for dinner'
  if (category) {
    const hit = BY_ID[category.id] ?? BY_LABEL[category.label.trim().toLowerCase()]
    if (hit) return hit
  }
  return BY_TYPE[type]
}
