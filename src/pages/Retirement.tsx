import React, { useMemo, useState, useEffect } from 'react'
import { useData } from '../store/DataContext'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { NumberField, TextField } from '../components/ui/Field'
import { GuideTour } from '../components/guide/GuideTour'
import { usePageGuide } from '../hooks/usePageGuide'
import { useIsPhone } from '../hooks/useIsPhone'
import { CheckIcon, HourglassIcon } from '../components/icons'
import { dcaPerMonth, portfolioSummary, totalCash } from '../lib/calc'
import { thb, thbCompact } from '../lib/format'
import { averageMonthlySpend } from '../modules/spend/logic'
import { useSpend } from '../modules/spend/useSpend'


const C_INVEST  = 'var(--color-crypto)'
const C_SAVINGS = 'var(--color-stocks)'
const C_TARGET  = 'var(--color-funds)'

// ── Math helpers ──────────────────────────────────────────────────────────────

function ageFromBirth(birthDate: string): number {
  const dob = new Date(birthDate)
  const now = new Date()
  let age = now.getFullYear() - dob.getFullYear()
  const m = now.getMonth() - dob.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--
  return age
}

function yearsUntilAge(currentAge: number, targetAge: number): number {
  return Math.max(targetAge - currentAge, 0)
}


function compoundGrowWithAnnualIncrease(
  principal: number,
  monthly: number,
  annualRate: number,
  years: number,
  annualIncreaseRate: number,
): number[] {
  const r = annualRate / 12
  const points: number[] = []
  let val = principal
  let currentMonthly = monthly
  for (let y = 0; y <= years; y++) {
    points.push(val)
    for (let m = 0; m < 12; m++) {
      val = val * (1 + r) + currentMonthly
    }
    // annualIncreaseRate is a relative growth (e.g. 0.05 = +5% per year)
    currentMonthly *= 1 + annualIncreaseRate
  }
  return points
}



function linearGrowWithAnnualIncrease(monthly: number, years: number, annualIncreaseRate: number): number[] {
  const pts: number[] = []
  let currentMonthly = monthly
  let total = 0
  for (let y = 0; y <= years; y++) {
    pts.push(total)
    total += currentMonthly * 12
    currentMonthly *= 1 + annualIncreaseRate
  }
  return pts
}

/** Minimum annual return rate to reach target — binary search. */
function solveMinRate(pv: number, monthly: number, years: number, target: number, annualIncreaseRate: number): number | null {
  if (target <= 0 || years <= 0) return null
  if (compoundGrowWithAnnualIncrease(pv, monthly, 5.0, years, annualIncreaseRate)[years] < target) return null
  let lo = 0, hi = 5.0
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (compoundGrowWithAnnualIncrease(pv, monthly, mid, years, annualIncreaseRate)[years] < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

function calculateCorpusNeeded(
  monthlySpend: number,
  yearsLeft: number,
  retirementYears: number,
  inflation: number,
  annualRate: number,
  strategy: 'lump_sum' | 'drawdown'
): number {
  const futureMonthlySpend = monthlySpend * Math.pow(1 + inflation, yearsLeft)
  if (strategy === 'lump_sum') {
    return futureMonthlySpend * 12 * retirementYears
  } else {
    const r = annualRate / 12
    const g = inflation / 12          // monthly inflation during retirement
    const totalMonths = retirementYears * 12
    if (totalMonths <= 0) return 0
    // When return ≈ inflation, each discounted term equals futureMonthlySpend
    if (Math.abs(r - g) < 1e-10) return futureMonthlySpend * totalMonths
    let pv = 0
    for (let m = 0; m < totalMonths; m++) {
      // Spending grows with inflation each month; discount back at nominal return
      pv += futureMonthlySpend * Math.pow(1 + g, m) / Math.pow(1 + r, m)
    }
    return pv
  }
}

/**
 * The absolute earliest age (currentAge+1 … planUntilAge-1) at which the plan
 * becomes genuinely viable. Completely independent of the user's chosen retireAge
 * so that "Could retire at" never changes just because the slider moves.
 *
 * To filter degenerate near-death crossovers (where corpus shrinks to near-zero
 * as retirement years approach 0), we require that the candidate age leaves at
 * least max(5, ⌈totalHorizon/3⌉) years of retirement remaining.
 * This correctly returns "Never" for low-savings + return<inflation plans, while
 * still finding the genuine early-retirement age when savings are large enough.
 */
function solveEarliestViableRetireAge(
  pv: number, monthly: number, annualRate: number, inflation: number,
  currentAge: number, planUntilAge: number,
  monthlySpendToday: number,
  strategy: 'lump_sum' | 'drawdown',
  annualIncreaseRate: number,
): number | null {
  // At least 1/3 of the total plan horizon must remain as retirement (floor of 5 yrs)
  const minRetYrs = Math.max(5, Math.ceil((planUntilAge - currentAge) / 3))
  const maxAge    = planUntilAge - minRetYrs

  for (let age = currentAge + 1; age <= maxAge; age++) {
    const yrs    = age - currentAge
    const retYrs = Math.max(planUntilAge - age, 0)
    const corpus    = calculateCorpusNeeded(monthlySpendToday, yrs, retYrs, inflation, annualRate, strategy)
    const projected = compoundGrowWithAnnualIncrease(pv, monthly, annualRate, yrs, annualIncreaseRate)[yrs]
    if (projected >= corpus) return age
  }
  return null
}

/** How much MORE monthly investment closes the shortfall — binary search. */
function solveMonthlyGap(
  pv: number, currentMonthly: number, annualRate: number, years: number, target: number, annualIncreaseRate: number
): number | null {
  if (target <= 0 || years <= 0) return null
  const maxMonthly = target / Math.max(years * 12, 1)
  if (compoundGrowWithAnnualIncrease(pv, currentMonthly + maxMonthly * 10, annualRate, years, annualIncreaseRate)[years] < target) return null
  let lo = 0, hi = maxMonthly * 10
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (compoundGrowWithAnnualIncrease(pv, currentMonthly + mid, annualRate, years, annualIncreaseRate)[years] < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// ── Sub-components ────────────────────────────────────────────────────────────

function HeroStat({ label, value, sub, color }: {
  label: string; value: string; sub?: string; color?: 'gain' | 'loss' | 'neutral'
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-ink-muted truncate">{label}</p>
      <p className={`mt-0.5 font-display text-base font-extrabold tnum leading-none truncate ${
        color === 'gain' ? 'text-gain-ink' : color === 'loss' ? 'text-loss-ink' : 'text-ink'
      }`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-faint truncate">{sub}</p>}
    </div>
  )
}

function MobileProjection({ projectedInvestment, projectedSavings, corpusNeeded, maxY }: {
  projectedInvestment: number; projectedSavings: number; corpusNeeded: number; maxY: number
}) {
  const investPct  = Math.min((projectedInvestment / maxY) * 100, 100)
  const savingsPct = Math.min((projectedSavings    / maxY) * 100, 100)
  const targetPct  = corpusNeeded > 0 ? Math.min((corpusNeeded / maxY) * 100, 100) : null
  return (
    <div className="space-y-4 py-1">
      <BarRow color={C_INVEST}  label="Investments (with growth)" value={thbCompact(projectedInvestment)} pct={investPct}  targetPct={targetPct} />
      <BarRow color={C_SAVINGS} label="Money you put in (no growth)" value={thbCompact(projectedSavings)}    pct={savingsPct} targetPct={targetPct} />
      {corpusNeeded > 0 && (
        <div className="flex items-center justify-between text-xs pt-1 border-t border-line">
          <span className="flex items-center gap-1.5 text-ink-muted">
            <svg aria-hidden="true" width={16} height={2}><line x1={0} y1={1} x2={16} y2={1} stroke={C_TARGET} strokeWidth={1.5} strokeDasharray="3 2" /></svg>
            Retirement goal
          </span>
          <span className="tnum font-semibold text-ink-soft">{thbCompact(corpusNeeded)}</span>
        </div>
      )}
    </div>
  )
}

function BarRow({ color, label, value, pct, targetPct }: {
  color: string; label: string; value: string; pct: number; targetPct: number | null
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="flex items-center gap-1.5 text-ink-muted">
          <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: color }} />
          {label}
        </span>
        <span className="tnum font-semibold text-ink">{value}</span>
      </div>
      <div className="relative h-2 rounded-full bg-surface-muted overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color, opacity: 0.85 }} />
        {targetPct !== null && targetPct <= 100 && (
          <div className="absolute top-0 bottom-0 w-px" style={{ left: `${targetPct}%`, background: C_TARGET, opacity: 0.7 }} />
        )}
      </div>
    </div>
  )
}

function Row({ label, value, bold, highlight, hint }: {
  label: React.ReactNode; value: string; bold?: boolean
  highlight?: 'gain' | 'loss'; hint?: string
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-ink-muted min-w-0 flex-1 leading-snug">{label}</span>
      <div className="text-right shrink-0">
        <span className={`tnum font-semibold ${
          highlight === 'gain' ? 'text-gain-ink' :
          highlight === 'loss' ? 'text-loss-ink' :
          bold ? 'font-bold text-ink' : 'text-ink-soft'
        } leading-none`}>{value}</span>
        {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
      </div>
    </div>
  )
}

function LegendItem({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-muted">
      <svg width={20} height={10} aria-hidden="true">
        <line x1={0} y1={5} x2={20} y2={5} stroke={color} strokeWidth={dashed ? 1.5 : 2.5} strokeDasharray={dashed ? '4 3' : undefined} />
      </svg>
      {label}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

const DEFAULT_BIRTH = '1996-10-16'

export function Retirement() {
  const {
    steps,
    isRunning,
    currentStepIndex,
    startTour,
    endTour,
    finishTour,
    nextStep,
    prevStep,
  } = usePageGuide('retirement')
  const { data, setRetirement, syncStatus, usdThb } = useData()
  const saved = data.retirement
  // What you really spend, from Spend: a starting point for spending after retirement
  const { transactions: spendTxns, settings: spendSettings } = useSpend()
  const realSpend = useMemo(() => averageMonthlySpend(spendTxns, spendSettings.cycle), [spendTxns, spendSettings.cycle])

  const [isInitialized, setIsInitialized] = useState(false)

  const [birthDate,      setBirthDate]      = useState(saved?.birthDate      ?? DEFAULT_BIRTH)
  const [monthlySpend,   setMonthlySpend]   = useState<number | ''>(saved?.monthlySpend   ?? '')
  const [retireAge,      setRetireAge]      = useState<number | ''>(saved?.retireAge      ?? 40)
  const [planUntilAge,   setPlanUntilAge]   = useState<number | ''>(saved?.deadAge        ?? 85)
  const [expectedReturn, setExpectedReturn] = useState<number | ''>((saved?.expectedReturn ?? 0.08) * 100)
  const [inflationRate,  setInflationRate]  = useState<number | ''>((saved?.inflationRate  ?? 0.03) * 100)
  const [annualSavingsGrowth, setAnnualSavingsGrowth] = useState<number | ''>((saved?.annualSavingsGrowth ?? 0) * 100)
  const [withdrawalStrategy, setWithdrawalStrategy] = useState<'lump_sum' | 'drawdown'>(saved?.withdrawalStrategy ?? 'lump_sum')
  const [mobileView,     setMobileView]     = useState<'chart' | 'bars'>('chart')

  const summary          = useMemo(() => portfolioSummary(data.holdings), [data.holdings])
  const dcaMonthly       = useMemo(() => dcaPerMonth(data.dcaPlans),      [data.dcaPlans])
  const [monthlyInvestField, setMonthlyInvestField] = useState<number | ''>(saved?.monthlyInvest ?? '')

  // Load saved settings from data/cloud once they become available
  useEffect(() => {
    if (syncStatus === 'synced' && !isInitialized) {
      if (saved) {
        if (saved.birthDate) setBirthDate(saved.birthDate)
        if (saved.monthlySpend) setMonthlySpend(saved.monthlySpend)
        if (saved.retireAge) setRetireAge(saved.retireAge)
        if (saved.deadAge) setPlanUntilAge(saved.deadAge)
        if (saved.expectedReturn !== undefined) setExpectedReturn(saved.expectedReturn * 100)
        if (saved.inflationRate !== undefined) setInflationRate(saved.inflationRate * 100)
        if (saved.annualSavingsGrowth !== undefined) setAnnualSavingsGrowth(saved.annualSavingsGrowth * 100)
        if (saved.withdrawalStrategy) setWithdrawalStrategy(saved.withdrawalStrategy)
        if (saved.monthlyInvest !== undefined) setMonthlyInvestField(saved.monthlyInvest)
      }
      setIsInitialized(true)
    }
  }, [syncStatus, saved, isInitialized])

  // Use the field value if set, otherwise fall back to live DCA total
  const investMonthly = Number(monthlyInvestField) > 0 ? Number(monthlyInvestField) : dcaMonthly
  const annualSavingsGrowthRate = (Number(annualSavingsGrowth) || 0) / 100

  // Sync field when dcaPlans change and user hasn't overridden
  useEffect(() => {
    if (isInitialized && !saved?.monthlyInvest) {
      setMonthlyInvestField(dcaMonthly > 0 ? dcaMonthly : '')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dcaMonthly, isInitialized])

  // ── Core derived values ──
  const currentAge      = ageFromBirth(birthDate)
  const inflation        = inflationRate === '' ? 0.03 : Number(inflationRate) / 100
  const annualRate       = expectedReturn === '' ? 0.08 : Number(expectedReturn) / 100
  const realReturn       = annualRate - inflation

  const plannedAge = Number(retireAge) || 40
  const plannedYearsLeft = yearsUntilAge(currentAge, plannedAge)
  const plannedRetirementYears = Math.max((Number(planUntilAge) || 85) - plannedAge, 0)
  const plannedFutureMonthlySpend = (Number(monthlySpend) || 0) * Math.pow(1 + inflation, plannedYearsLeft)
  const plannedCorpusNeeded = calculateCorpusNeeded(
    Number(monthlySpend) || 0,
    plannedYearsLeft,
    plannedRetirementYears,
    inflation,
    annualRate,
    withdrawalStrategy
  )

  // The earliest age at which the plan is viable — independent of plannedAge
  const earliestViableAge = useMemo(
    () => solveEarliestViableRetireAge(
          summary.value, investMonthly, annualRate, inflation,
          currentAge, Number(planUntilAge) || 85,
          Number(monthlySpend) || 0,
          withdrawalStrategy,
          annualSavingsGrowthRate
        ),
    [summary.value, investMonthly, annualRate, inflation, currentAge, planUntilAge, monthlySpend, withdrawalStrategy, annualSavingsGrowthRate],
  )

  const couldRetireAge = useMemo(() => {
    if (earliestViableAge !== null) {
      return {
        label: 'Earliest retirement age',
        value: `${earliestViableAge} yrs`,
        // Green if achievable on or before the planned date, red if needs to be later
        highlight: earliestViableAge <= plannedAge ? 'gain' as const : 'loss' as const,
      }
    }
    return { label: 'Earliest retirement age', value: 'Not enough yet', highlight: 'loss' as const }
  }, [earliestViableAge, plannedAge])

  const yearsLeft = plannedYearsLeft
  const retirementYears = plannedRetirementYears
  const futureMonthlySpend = plannedFutureMonthlySpend
  const corpusNeeded = plannedCorpusNeeded

  const investLine  = useMemo(
    () => compoundGrowWithAnnualIncrease(summary.value, investMonthly, annualRate, yearsLeft, annualSavingsGrowthRate),
    [summary.value, investMonthly, annualRate, yearsLeft, annualSavingsGrowthRate]
  )
  const savingsLine = useMemo(
    () => linearGrowWithAnnualIncrease(investMonthly, yearsLeft, annualSavingsGrowthRate),
    [investMonthly, yearsLeft, annualSavingsGrowthRate]
  )

  const projectedInvestment = investLine[investLine.length - 1] ?? 0
  const projectedSavings    = savingsLine[savingsLine.length - 1] ?? 0
  const gap                 = projectedInvestment - corpusNeeded
  const onTrack             = gap >= 0

  const totalCashVal = useMemo(() => totalCash({ cashAccounts: data.cashAccounts }, usdThb), [data.cashAccounts, usdThb])
  const currentNetWorth = summary.value + totalCashVal
  const monthlySpendVal = Number(monthlySpend) || 0
  const runwayYears = monthlySpendVal > 0 ? (currentNetWorth / (monthlySpendVal * 12)) : null

  const coastFiTarget = useMemo(() => {
    if (corpusNeeded > 0 && yearsLeft > 0 && realReturn > -1) {
      return corpusNeeded / Math.pow(1 + realReturn, yearsLeft)
    }
    return corpusNeeded
  }, [corpusNeeded, yearsLeft, realReturn])

  const milestoneList = useMemo(() => [
    {
      id: 'runway_1y',
      name: '1-year safety net',
      desc: 'Your savings cover one year of spending after retirement',
      valueLabel: thbCompact(monthlySpendVal * 12),
      completed: monthlySpendVal > 0 && currentNetWorth >= (monthlySpendVal * 12),
      progress: monthlySpendVal > 0 ? (currentNetWorth / (monthlySpendVal * 12)) * 100 : 0,
    },
    {
      id: 'coast_fi',
      name: 'Coasting',
      desc: 'What you have invested now is enough to grow to your goal without adding more',
      valueLabel: thbCompact(coastFiTarget),
      completed: corpusNeeded > 0 && currentNetWorth >= coastFiTarget,
      progress: coastFiTarget > 0 ? (currentNetWorth / coastFiTarget) * 100 : 0,
    },
    {
      id: 'lean_fi',
      name: 'Lean retirement',
      desc: 'Savings reach 75% of your retirement goal',
      valueLabel: thbCompact(corpusNeeded * 0.75),
      completed: corpusNeeded > 0 && currentNetWorth >= (corpusNeeded * 0.75),
      progress: corpusNeeded > 0 ? (currentNetWorth / (corpusNeeded * 0.75)) * 100 : 0,
    },
    {
      id: 'fi',
      name: 'Financial freedom',
      desc: 'Savings reach your full retirement goal',
      valueLabel: thbCompact(corpusNeeded),
      completed: corpusNeeded > 0 && currentNetWorth >= corpusNeeded,
      progress: corpusNeeded > 0 ? (currentNetWorth / corpusNeeded) * 100 : 0,
    },
  ], [monthlySpendVal, currentNetWorth, coastFiTarget, corpusNeeded])

  const minRate = useMemo(
    () => plannedCorpusNeeded > 0 && plannedYearsLeft > 0 ? solveMinRate(summary.value, investMonthly, plannedYearsLeft, plannedCorpusNeeded, annualSavingsGrowthRate) : null,
    [summary.value, investMonthly, plannedYearsLeft, plannedCorpusNeeded, annualSavingsGrowthRate],
  )
  const rateGap = minRate !== null ? annualRate - minRate : null

  const monthlyGap = useMemo(
    () => !onTrack && plannedCorpusNeeded > 0 && plannedYearsLeft > 0
      ? solveMonthlyGap(summary.value, investMonthly, annualRate, plannedYearsLeft, plannedCorpusNeeded, annualSavingsGrowthRate)
      : null,
    [onTrack, summary.value, investMonthly, annualRate, plannedYearsLeft, plannedCorpusNeeded, annualSavingsGrowthRate],
  )

  // ── Persist settings ──
  useEffect(() => {
    if (isInitialized && monthlySpend !== '' && retireAge !== '' && planUntilAge !== '') {
      setRetirement({
        monthlySpend:   Number(monthlySpend),
        retireAge:      Number(retireAge),
        deadAge:        Number(planUntilAge),
        inflationRate:  inflation,
        expectedReturn: annualRate,
        birthDate,
        monthlyInvest:  Number(monthlyInvestField) > 0 ? Number(monthlyInvestField) : undefined,
        annualSavingsGrowth: Number(annualSavingsGrowth) > 0 ? Number(annualSavingsGrowth) / 100 : undefined,
        withdrawalStrategy,
      })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthlySpend, retireAge, planUntilAge, inflationRate, expectedReturn, birthDate, monthlyInvestField, annualSavingsGrowth, withdrawalStrategy, isInitialized])

  // ── SVG chart ──
  const maxY  = Math.max(corpusNeeded * 1.1, projectedInvestment * 1.05, projectedSavings * 1.05, 1)
  // Phones draw on a narrower canvas so the labels stay near their real size instead of shrinking with the SVG
  const isPhone = useIsPhone()
  const chartH = 220, chartW = isPhone ? 380 : 560
  const padL = 76, padR = 16, padT = 16, padB = 36
  const innerW = chartW - padL - padR
  const innerH = chartH - padT - padB

  const toX = (i: number, total: number) => padL + (i / Math.max(total - 1, 1)) * innerW
  const toY = (v: number) => padT + innerH - (v / maxY) * innerH
  function makePath(pts: number[]) {
    return pts.map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i, pts.length).toFixed(1)} ${toY(v).toFixed(1)}`).join(' ')
  }
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({ v: maxY * r, y: toY(maxY * r) }))

  return (
    <>
      <PageHeader
        eyebrow="Invest"
        title="Retirement planner"
        onStartGuide={startTour}
        subtitle={`Age ${currentAge} · ${yearsLeft} years until retirement`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ── Left Column (5 cols): Inputs & Runway Milestones ── */}
        <div className="lg:col-span-5 xl:col-span-5 space-y-6">
          {/* ── Left: Inputs ── */}
          <div id="guide-retirement-settings">
            <Card className="card-bleed-mobile animate-rise">
            <h2 className="mb-5 font-display text-lg font-extrabold text-ink">Your retirement plan</h2>
            <div className="space-y-4">
              <TextField
                label="Date of birth"
                type="date"
                value={birthDate}
                onChange={setBirthDate}
              />
              <NumberField
                label="Monthly spending after retirement"
                prefix="฿"
                hint="In today's money"
                value={monthlySpend}
                onChange={setMonthlySpend}
                placeholder="Enter baht"
              />
              {realSpend && Math.round(realSpend.average / 100) * 100 !== monthlySpend && (
                <button
                  type="button"
                  onClick={() => setMonthlySpend(Math.round(realSpend.average / 100) * 100)}
                  className="-mt-2 flex w-full items-center justify-between gap-3 rounded-xl bg-brand-soft px-3 py-2 text-left text-xs text-brand-ink transition-colors hover:bg-brand-soft/70 cursor-pointer"
                >
                  <span>
                    You spend about <b className="tnum">{thb(realSpend.average)}</b> a month (last {realSpend.months} months in Spend)
                  </span>
                  <span className="shrink-0 font-bold">Use</span>
                </button>
              )}
              <div>
                <span className="text-sm font-semibold text-ink-soft block mb-1.5">
                  How you will use your savings
                </span>
                <SegmentedControl
                  value={withdrawalStrategy}
                  onChange={setWithdrawalStrategy}
                  options={[
                    {
                      value: 'lump_sum',
                      label: (
                        <span className="inline-block text-center leading-tight">
                          <span>All at once</span>{' '}
                          <span className="block sm:inline text-xs opacity-75 font-normal">
                            (Lump Sum)
                          </span>
                        </span>
                      ),
                    },
                    {
                      value: 'drawdown',
                      label: (
                        <span className="inline-block text-center leading-tight">
                          <span>A bit each year</span>{' '}
                          <span className="block sm:inline text-xs opacity-75 font-normal">
                            (Drawdown)
                          </span>
                        </span>
                      ),
                    },
                  ]}
                />
                <p className="mt-1 text-xs text-ink-muted leading-relaxed">
                  {withdrawalStrategy === 'lump_sum'
                    ? 'Take everything out on retirement day (no further investing)'
                    : 'Withdraw a little each year while the rest stays invested and keeps growing'}
                </p>
              </div>
              <div className="grid items-end grid-cols-2 gap-3">
                <NumberField
                  label="Retire at age"
                  value={retireAge}
                  onChange={setRetireAge}
                  placeholder="If empty, 40"
                  min={currentAge + 1}
                  max={100}
                />
                <NumberField
                  label="Plan to have money until age"
                  value={planUntilAge}
                  onChange={setPlanUntilAge}
                  placeholder="If empty, 85"
                  min={Number(retireAge) + 1}
                  max={120}
                />
              </div>
              <div className="grid items-end grid-cols-2 gap-3">
                <NumberField
                  label="Invest each month"
                  prefix="฿"
                  value={monthlyInvestField}
                  onChange={setMonthlyInvestField}
                  placeholder={dcaMonthly > 0 ? `≈ ${Math.round(dcaMonthly).toLocaleString()}` : 'Enter baht'}
                />
                <NumberField
                  label="Increase investing each year by"
                  suffix="%"
                  value={annualSavingsGrowth}
                  onChange={setAnnualSavingsGrowth}
                  placeholder="Optional"
                  min={0}
                />
              </div>
              <div className="grid items-end grid-cols-2 gap-3">
                <NumberField
                  label="Expected yearly return"
                  suffix="%"
                  value={expectedReturn}
                  onChange={setExpectedReturn}
                  placeholder="If empty, 8"
                  min={0}
                />
                <NumberField
                  label="Inflation rate"
                  suffix="%"
                  value={inflationRate}
                  onChange={setInflationRate}
                  placeholder="If empty, 3"
                  min={0}
                />
              </div>
            </div>

            {/* Summary: simplified per user request */}
            <div className="mt-5 rounded-2xl bg-surface-muted px-4 py-3 space-y-2">
              <Row label="Years of saving"  value={`${yearsLeft} yrs`} />
              <Row label={couldRetireAge.label} value={couldRetireAge.value} highlight={couldRetireAge.highlight} />
              <Row label="Years in retirement"  value={`${retirementYears} yrs`} />
              {Number(monthlySpend) > 0 && (
                <Row
                  label="Monthly spending at retirement"
                  value={`${thbCompact(futureMonthlySpend)}/month`}
                />
              )}
            </div>
          </Card>
        </div>

        {/* ── Wealth Runway & Milestones ── */}
        <div id="guide-retirement-freedom">
          <Card className="card-bleed-mobile animate-rise">
            <h2 className="mb-1 font-display text-lg font-extrabold text-ink">Safety net & milestones</h2>
            <p className="text-sm text-ink-muted mb-4">
              How long your savings could last and how close you are to financial freedom
            </p>

            {/* Runway Large display */}
            <div className="rounded-2xl bg-surface-muted px-4 py-4 mb-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-ink-muted">How long your current savings would last</p>
                <p className="mt-1 font-display text-3xl font-extrabold tnum text-ink leading-none">
                  {runwayYears !== null ? `${runwayYears.toFixed(1)} yrs` : '-'}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {runwayYears !== null
                    ? `Covers spending of ฿${(monthlySpendVal * 12).toLocaleString()}/year`
                    : 'Enter your monthly spending to calculate'}
                </p>
              </div>
              <div className="h-12 w-12 shrink-0 rounded-full bg-brand-soft text-link flex items-center justify-center">
                <HourglassIcon className="h-5 w-5" />
              </div>
            </div>

            {/* Milestones list */}
            <div className="space-y-3.5">
              <h3 className="text-xs font-semibold text-ink-muted">Milestones</h3>
              <div className="divide-y divide-line">
                {milestoneList.map((m) => (
                  <div key={m.id} className="flex items-start gap-3 py-3">
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      m.completed ? 'bg-gain-strong text-white' : 'bg-surface-muted text-ink-faint border border-line-strong'
                    }`}>
                      {m.completed ? <CheckIcon className="h-3 w-3" strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-ink min-w-0 flex-1 leading-snug">{m.name}</p>
                        <span className="tnum text-xs font-bold text-ink-soft shrink-0">{m.valueLabel}</span>
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">{m.desc}</p>
                      
                      {/* Progress bar for this milestone if not completed */}
                      {!m.completed && m.progress > 0 && (
                        <div className="mt-2 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand"
                            style={{ width: `${Math.min(100, m.progress)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
        </div>

        {/* ── Right Column (7 cols): Projection Chart ── */}
        <div id="guide-retirement-chart" className="lg:col-span-7 xl:col-span-7 space-y-6">
          <Card className="card-bleed-mobile animate-rise">
            {/* Hero stats row */}
            <div className="mb-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-xs font-medium text-ink-muted">Projected savings at retirement</p>
                  <p className="mt-0.5 font-display text-4xl font-extrabold tnum text-ink leading-none">
                    {thbCompact(projectedInvestment)}
                  </p>
                </div>
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-full px-3.5 py-1.5 text-sm font-bold flex items-center gap-1.5 shrink-0 ${
                    onTrack ? 'bg-gain/10 text-gain-ink' : 'bg-loss/10 text-loss-ink'
                  }`}
                >
                  {onTrack ? (
                    <>
                      <svg aria-hidden="true" width={12} height={12} viewBox="0 0 12 12" fill="none">
                        <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      On track
                    </>
                  ) : (
                    <>
                      <svg aria-hidden="true" width={12} height={12} viewBox="0 0 12 12" fill="none">
                        <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
                      </svg>
                      Short of your goal
                    </>
                  )}
                </div>
              </div>

              {/* Secondary hero stats */}
              {corpusNeeded > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-surface-muted px-3 py-3">
                  <HeroStat
                    label={onTrack ? 'Above your goal by' : 'Still missing'}
                    value={thbCompact(Math.abs(gap))}
                    color={onTrack ? 'gain' : 'loss'}
                  />
                  <HeroStat
                    label="Real return"
                    value={`${(realReturn * 100).toFixed(1)}%`}
                    sub="After inflation"
                    color={realReturn >= 0 ? 'gain' : 'loss'}
                  />
                  {minRate !== null ? (
                    <HeroStat
                      label="Minimum return needed"
                      value={`${(minRate * 100).toFixed(1)}%`}
                      sub={rateGap !== null ? `${rateGap >= 0 ? '+' : ''}${(rateGap * 100).toFixed(1)}% safety margin` : undefined}
                      color={rateGap !== null ? (rateGap >= 0 ? 'gain' : 'loss') : 'neutral'}
                    />
                  ) : (
                    <HeroStat label="Minimum return needed" value="Not possible" color="loss" />
                  )}
                </div>
              )}

              {/* Shortfall callout — two paths to close the gap */}
              {!onTrack && (monthlyGap !== null || (earliestViableAge !== null && earliestViableAge > plannedAge)) && (
                <div className="mt-3 rounded-2xl border border-loss/20 bg-loss-soft px-4 py-4 space-y-1">
                  {/* Header */}
                  <div className="flex items-center gap-2 mb-3">
                    <svg className="h-4 w-4 shrink-0 text-loss-ink" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8}>
                      <path d="M8 6v3M8 11.5v.5" strokeLinecap="round" />
                      <circle cx={8} cy={8} r={6.5} />
                    </svg>
                    <p className="text-sm font-bold text-loss-ink">Ways to reach your goal:</p>
                  </div>
                  {/* Path items */}
                  <div className="space-y-3">
                    {monthlyGap !== null && monthlyGap > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-loss/20 text-xs font-bold text-loss-ink">1</span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-loss-ink leading-snug">
                            Invest an extra <span className="font-bold">{thbCompact(monthlyGap)}</span> per month
                          </p>
                          <p className="text-xs text-loss-ink/60 mt-0.5">That makes {thbCompact(investMonthly + monthlyGap)} per month</p>
                        </div>
                      </div>
                    )}
                    {earliestViableAge !== null && earliestViableAge > plannedAge ? (
                      <div className="flex items-start gap-3">
                        <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-loss/20 text-xs font-bold text-loss-ink">2</span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-loss-ink leading-snug">
                            Retire at age <span className="font-bold">{earliestViableAge}</span> instead of {Number(retireAge) || 40}
                          </p>
                          <p className="text-xs text-loss-ink/60 mt-0.5">
                            That gives your money {earliestViableAge - (Number(retireAge) || 40)} more years to grow
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-loss/10 text-xs font-bold text-loss-ink/40">2</span>
                        <p className="text-xs text-loss-ink/50 leading-snug">Retiring later is still not enough within the age range you set</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile view toggle */}
            <div className=" flex gap-1 mb-4">
              {(['chart', 'bars'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setMobileView(v)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    mobileView === v ? 'bg-primary text-white' : 'bg-surface-muted text-ink-soft'
                  }`}
                >
                  {v === 'chart' ? 'Line' : 'Bars'}
                </button>
              ))}
            </div>

            {/* Mobile bars */}
            {mobileView === 'bars' && (
              <div className=" mb-3">
                <MobileProjection
                  projectedInvestment={projectedInvestment}
                  projectedSavings={projectedSavings}
                  corpusNeeded={corpusNeeded}
                  maxY={maxY}
                />
              </div>
            )}

            {/* SVG line chart */}
            <div className={`overflow-x-auto ${mobileView === 'bars' ? 'hidden ' : ''}`}>
              <svg
                style={{ minWidth: 320 }}
                role="img"
                aria-label="Chart of your retirement savings growth"
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full"
              >
                <title>Chart of your retirement savings growth</title>
                {yTicks.map(({ v, y }) => (
                  <g key={v}>
                    <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="var(--color-line)" strokeWidth={1} />
                    <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={14} fill="var(--color-ink-muted)">
                      {thbCompact(v)}
                    </text>
                  </g>
                ))}
                {investLine.map((_, i) => {
                  if (i % Math.max(Math.floor(yearsLeft / 5), 1) !== 0 && i !== yearsLeft) return null
                  return (
                    <text key={i} x={toX(i, investLine.length)} y={chartH - padB + 18}
                      textAnchor="middle" fontSize={15} fill="var(--color-ink-muted)">
                      {currentAge + i}
                    </text>
                  )
                })}
                <line x1={toX(investLine.length - 1, investLine.length)} x2={toX(investLine.length - 1, investLine.length)}
                  y1={padT} y2={chartH - padB} stroke="var(--color-line)" strokeWidth={1} strokeDasharray="4 3" opacity={0.45} />
                <text x={(padL + chartW - padR) / 2} y={chartH - 4} textAnchor="middle" fontSize={14} fill="var(--color-ink-muted)">
                  Age (years)
                </text>
                {corpusNeeded > 0 && corpusNeeded <= maxY && (
                  <>
                    <line x1={padL} y1={toY(corpusNeeded)} x2={chartW - padR} y2={toY(corpusNeeded)}
                      stroke={C_TARGET} strokeWidth={1.5} strokeDasharray="5 4" opacity={0.6} />
                    <text x={chartW - padR - 2} y={toY(corpusNeeded) - 4}
                      textAnchor="end" fontSize={12} fill={C_TARGET} opacity={0.8}>
                      Goal {thbCompact(corpusNeeded)}
                    </text>
                  </>
                )}
                <path d={makePath(savingsLine)} fill="none" stroke={C_SAVINGS} strokeWidth={2}   strokeLinejoin="round" />
                <path d={makePath(investLine)}  fill="none" stroke={C_INVEST}  strokeWidth={2.5} strokeLinejoin="round" />
                <circle cx={toX(investLine.length  - 1, investLine.length)}  cy={toY(projectedInvestment)} r={4} fill={C_INVEST}  />
                <circle cx={toX(savingsLine.length - 1, savingsLine.length)} cy={toY(projectedSavings)}    r={4} fill={C_SAVINGS} />
              </svg>
            </div>

            {/* Legend */}
            <div className={`mt-3 flex flex-wrap gap-4 ${mobileView === 'bars' ? 'hidden ' : ''}`}>
              <LegendItem color={C_INVEST}  label={`Investments with growth (projected ${thbCompact(projectedInvestment)})`} />
              <LegendItem color={C_SAVINGS} label={`Money you put in (projected ${thbCompact(projectedSavings)})`} />
              {corpusNeeded > 0 && <LegendItem color={C_TARGET} label={`Retirement goal (${thbCompact(corpusNeeded)})`} dashed />}
            </div>
          </Card>
        </div>
      </div>

      <GuideTour
        isOpen={isRunning}
        steps={steps}
        currentStepIndex={currentStepIndex}
        onNext={nextStep}
        onPrev={prevStep}
        onClose={endTour}
        onFinish={finishTour}
      />
    </>
  )
}

