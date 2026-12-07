// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('extract-expense pass 2 invoice date rule', () => {
  it('requires Swiss dates to be day first and returned as ISO', () => {
    const source = readFileSync('supabase/functions/extract-expense/index.ts', 'utf8')
    const rule = source.split('\n').find(line => line.startsWith('- "datum" ='))
    expect(rule).toContain('invoice date (Rechnungsdatum, Datum), NOT due date')
    expect(rule).toContain('DAY/MONTH/YEAR, never month first')
    for (const example of ['02/12/2026', '02.12.2026', '2.12.26', '02-12-2026']) {
      expect(rule).toContain(example)
    }
    expect(rule).toContain('2 December 2026')
    expect(rule).toContain('ISO YYYY-MM-DD (2026-12-02 for these examples)')
  })
})
