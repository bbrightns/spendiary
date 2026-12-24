/** Window event the Mochi save burst listens for. Kept apart from SaveBurst.tsx so that file exports only a component. */
export const SAVE_BURST_EVENT = 'spendiary:saved'

/** Call after a new entry is saved: in the Mochi theme, hearts and baht coins float up from the + */
export function celebrateSave() {
  window.dispatchEvent(new Event(SAVE_BURST_EVENT))
}
