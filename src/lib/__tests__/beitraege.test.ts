import { describe, expect, it } from 'vitest'
import { isBeitragFaellig, isMonatsbeitrag } from '@/lib/beitraege'

describe('isMonatsbeitrag', () => {
  it.each([
    ['2023-12-01', 300, true],
    ['2023-12-01', 400, false],
    ['2024-01-01', 400, true],
    ['2024-01-01', 300, false],
    ['2026-07-01', 400, true],
    ['2026-07-01', 500, false],
    ['2026-07-01', 200, false],
    ['2026-07-08', 400, false],
    ['2026-07-08', 500, false],
  ])('classifies %s / CHF %s as monthly: %s', (monat, betrag, expected) => {
    expect(isMonatsbeitrag({ monat, betrag })).toBe(expected)
  })
})

describe('isBeitragFaellig', () => {
  it('becomes due at local midnight on the first, not the last day', () => {
    expect(isBeitragFaellig('roger', 2026, 11, new Date(2026, 10, 30, 23, 59, 59, 999))).toBe(false)
    expect(isBeitragFaellig('roger', 2026, 11, new Date(2026, 11, 1))).toBe(true)
    expect(isBeitragFaellig('dani', 2026, 11, new Date(2026, 11, 15))).toBe(true)
  })

  it('never makes pre-membership months due, even after the start', () => {
    for (let month = 0; month < 6; month++) {
      expect(isBeitragFaellig('jan', 2026, month, new Date(2027, 0, 1))).toBe(false)
    }
    expect(isBeitragFaellig('jan', 2025, 11, new Date(2027, 0, 1))).toBe(false)
  })

  it('makes Jan liable from July 1, while keeping future months not due', () => {
    expect(isBeitragFaellig('jan', 2026, 6, new Date(2026, 5, 30, 23, 59))).toBe(false)
    expect(isBeitragFaellig('jan', 2026, 6, new Date(2026, 6, 1))).toBe(true)
    expect(isBeitragFaellig('jan', 2026, 7, new Date(2026, 6, 1))).toBe(false)
  })

  it('keeps a future year not due until January 1', () => {
    expect(isBeitragFaellig('roger', 2027, 0, new Date(2026, 11, 31, 23, 59))).toBe(false)
    expect(isBeitragFaellig('roger', 2027, 0, new Date(2027, 0, 1))).toBe(true)
  })
})
