import type { Fahrer } from '@/lib/fahrer'
import type { Beitrag } from '@/types'

// Month indices are zero-based. Omitted members pay from the beginning.
export const FAHRER_START: Partial<Record<Fahrer, { year: number; month: number }>> = {
  jan: { year: 2026, month: 6 },
}

export function getMonatsbeitragBetrag(jahr: number): number {
  return jahr <= 2023 ? 300 : 400
}

// Preserve the income table's existing classification: standard amount on the 1st.
export function isMonatsbeitrag(beitrag: Pick<Beitrag, 'betrag' | 'monat'>): boolean {
  const jahr = Number(beitrag.monat.slice(0, 4))
  return Number(beitrag.betrag) === getMonatsbeitragBetrag(jahr) && beitrag.monat.endsWith('-01')
}

export function isBeforeStart(fahrer: Fahrer, jahr: number, monatIdx: number): boolean {
  const start = FAHRER_START[fahrer]
  return !!start && (jahr < start.year || (jahr === start.year && monatIdx < start.month))
}

export function isBeitragFaellig(fahrer: Fahrer, jahr: number, monatIdx: number, now = new Date()): boolean {
  return !isBeforeStart(fahrer, jahr, monatIdx) && new Date(jahr, monatIdx, 1) <= now
}
