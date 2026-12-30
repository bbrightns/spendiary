/**
 * Every localStorage key the app uses, in one place. Only per-device settings, caches and changes
 * still waiting to be saved live here; the user's data is in Supabase. The values are what older builds saved under, so
 * never change one without migrating the old key.
 */
export const STORAGE_KEYS = {
  // Preferences (also carried in backups)
  theme: 'spendiary.theme',
  pnlDisplay: 'spendiary_pnl_display',
  tradesRecentSearches: 'spendiary_trades_recent_searches',
  goldSellUnit: 'spendiary_gold_sell_unit',
  // How a fund or gold buy was last typed in on Log buy (NAV or units; grams, gold baht or a price)
  logBuyFundInput: 'spendiary.log_buy_fund_input',
  logBuyGoldInput: 'spendiary.log_buy_gold_input',
  rebalanceExcludeSafeHaven: 'spendiary_rebalance_exclude_safe_haven',

  // Navigation and search history
  navStyle: 'spendiary.nav_style',
  // Which theme: Classic or Mochi (light/dark is `theme`)
  look: 'spendiary.look',
  lastSide: 'spendiary.last_side',
  lastSpendPath: 'spendiary.last_spend_path',
  lastInvestPath: 'spendiary.last_invest_path',
  paletteUsage: 'spendiary.palette_usage',
  paletteRecent: 'spendiary.palette_recent',
  spendRecentSearches: 'spendiary.spend_recent_searches',

  // Price caches
  usdThb: 'spendiary.cached_usd_thb',
  usdThbAt: 'spendiary.cached_usd_thb_at',
  pricesUpdatedAt: 'spendiary.cached_prices_last_updated',
  goldThbPerGram: 'spendiary.cached_gold_thb_gram',

  // Sign-in and sync
  lastUserId: 'spendiary.last_user_id',
  lastSyncedTime: 'spendiary.last_synced_time',
  testData: 'spendiary.test_data',
  // Changes the cloud hasn't confirmed yet (store/outbox.ts); removed once saved
  outbox: 'spendiary.outbox',

  // The day the logging-streak popup last showed. No longer written (the popup now shows only on sticker days); kept so sign-out still clears it
  streakShownOn: 'spendiary.streak_shown_on',

  // One-time hints
  todayDcaHintSeen: 'spendiary.hint_today_dca_seen',
} as const

/** Kept on the device but written from one person's data: searches, items they opened, changes not saved yet */
const PERSONAL_KEYS = [
  STORAGE_KEYS.spendRecentSearches,
  STORAGE_KEYS.tradesRecentSearches,
  STORAGE_KEYS.paletteRecent,
  STORAGE_KEYS.paletteUsage,
  STORAGE_KEYS.streakShownOn,
  STORAGE_KEYS.outbox,
]

/**
 * Called when someone signs out, clears their data, or another account signs in on this browser,
 * so the next person doesn't see the last one's searches. Preferences and price caches stay.
 */
export function clearPersonalTraces(storage: Pick<Storage, 'removeItem'>) {
  for (const key of PERSONAL_KEYS) {
    try {
      storage.removeItem(key)
    } catch {
      // storage unavailable: nothing was kept either
    }
  }
}
