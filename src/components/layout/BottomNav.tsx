import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { mobileNavItems, moreSheetItems, isNavPathActive } from './nav'
import { useData } from '../../store/DataContext'
import { isDividendReceivedThisMonth, shouldConfirmBuy } from '../../lib/calc'
import { useNavStyle } from '../../hooks/useNavStyle'
import { Modal } from '../ui/Modal'
import { NavSheetList } from './NavSheetList'
import { TabBar, type TabSpec } from './TabBar'
import { SIDE_ACTIVE } from '../tones'

const ON = SIDE_ACTIVE.invest

/** Mobile tab bar while in Invest: Home · Port · DCA · Trades · More. Same look as Spend's (Settings → Appearance → Tab bar), without the +. */
export function BottomNav() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { data } = useData()
  const { navStyle } = useNavStyle()
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false)

  const dcaAlertCount = data.dcaPlans.filter((p) => shouldConfirmBuy(p)).length
  const currentMonth = new Date().getMonth() + 1
  const dividendAlertCount = (data.holdings ?? []).filter(
    (h) =>
      h.paysDividend &&
      (h.dividendMonths ?? []).includes(currentMonth) &&
      !isDividendReceivedThisMonth(h.id, data.dividendRecords),
  ).length

  // Close sheet on route change
  useEffect(() => {
    setIsMoreSheetOpen(false)
  }, [pathname])

  // "More" lights up while browsing any of its sheet destinations
  const moreActive = moreSheetItems.some((sub) => (sub.exact ? pathname === sub.to : pathname.startsWith(sub.to)))

  const tabs: TabSpec[] = mobileNavItems.map((item) =>
    item.isAction
      ? {
          key: item.id,
          label: item.label,
          short: item.short,
          icon: item.icon,
          active: moreActive,
          badge: dividendAlertCount,
          badgeLabel: dividendAlertCount === 1 ? 'dividend to record' : 'dividends to record',
          onClick: () => setIsMoreSheetOpen((prev) => !prev),
          extra: { 'aria-expanded': isMoreSheetOpen, 'aria-haspopup': 'dialog' },
        }
      : {
          key: item.id,
          label: item.label,
          short: item.short,
          icon: item.icon,
          to: item.to || '/',
          active: isNavPathActive(item.to || '/', pathname, item.exact),
          badge: item.id === 'dca' ? dcaAlertCount : 0,
          badgeLabel: dcaAlertCount === 1 ? 'buy to confirm' : 'buys to confirm',
        },
  )

  return (
    <>
      <TabBar look={navStyle} tabs={tabs} tone={ON} />

      <Modal open={isMoreSheetOpen} onClose={() => setIsMoreSheetOpen(false)} title="More" description="Dividends, cash, planning tools & reports">
        <NavSheetList
          items={moreSheetItems}
          activePath={pathname}
          badgeFor={(to) => (to === '/dividends' ? dividendAlertCount : 0)}
          onSelect={(to) => {
            setIsMoreSheetOpen(false)
            navigate(to)
          }}
        />
      </Modal>
    </>
  )
}
