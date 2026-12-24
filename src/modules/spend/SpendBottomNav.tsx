import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isNavPathActive, isSubItemActive, type NavSubItem } from '../../components/layout/nav'
import { NavSheetList } from '../../components/layout/NavSheetList'
import { Modal } from '../../components/ui/Modal'
import { DotsHorizontalIcon } from '../../components/icons'
import { TabBar, type TabSpec } from '../../components/layout/TabBar'
import { useNavStyle } from '../../hooks/useNavStyle'
import { isLiabilityActionableThisMonth } from '../../lib/calc'
import { useData } from '../../store/DataContext'
import { spendAccountsItem, spendLoansItem, spendMoreItems, spendOverviewItem, spendRecurringItem, spendSettingsItem, spendTxnsItem } from './nav'
import { openQuickAdd } from './sheetEvents'
import { SIDE_ACTIVE } from './tones'
import { useSpend } from './useSpend'

const ON = SIDE_ACTIVE.spend

/** Mobile tab bar while in Spend: Home · Accounts · [+] · History · More (Invest switch lives in the header). Its look is picked in Settings → Appearance. */
export function SpendBottomNav() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { navStyle } = useNavStyle()
  const { reminders, dueRecurring } = useSpend()
  const [moreOpen, setMoreOpen] = useState(false)
  const loansDue = (useData().data.liabilities ?? []).filter((l) => isLiabilityActionableThisMonth(l)).length
  // "More" lights up while on any page inside it, except Settings: the header gear already shows that one
  const moreActive = spendMoreItems.some((item) => item !== spendSettingsItem && isSubItemActive(item, pathname))

  useEffect(() => setMoreOpen(false), [pathname])

  const page = (item: NavSubItem, rest: Partial<TabSpec> = {}): TabSpec => ({
    key: item.to,
    label: item.label,
    short: item.short,
    icon: item.icon,
    to: item.to,
    active: isNavPathActive(item.to, pathname, item.exact),
    ...rest,
  })
  const tabs: TabSpec[] = [
    page(spendOverviewItem, { badge: dueRecurring.length }),
    page(spendAccountsItem, { badge: reminders.length, badgeLabel: reminders.length === 1 ? 'bill due' : 'bills due' }),
    page(spendTxnsItem),
    {
      key: 'more',
      label: 'More',
      short: 'More',
      icon: DotsHorizontalIcon,
      active: moreActive,
      onClick: () => setMoreOpen((v) => !v),
      extra: { 'aria-expanded': moreOpen, 'aria-haspopup': 'dialog' },
    },
  ]

  return (
    <>
      <TabBar look={navStyle} tabs={tabs} tone={ON} onAdd={() => openQuickAdd()} addLabel="Quick add transaction" />

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More" description="Bills, loans, analysis and settings">
        <NavSheetList
          items={spendMoreItems}
          activePath={pathname}
          // Due bills already badge the Home tab (where they're logged); the sheet row repeats it so the page is easy to find
          badgeFor={(to) => (to === spendRecurringItem.to ? dueRecurring.length : to === spendLoansItem.to ? loansDue : 0)}
          onSelect={(to) => {
            setMoreOpen(false)
            navigate(to)
          }}
        />
      </Modal>
    </>
  )
}
