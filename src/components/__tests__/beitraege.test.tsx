import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import { BeitraegeGrid } from '@/components/finanzen/BeitraegeGrid'
import { EinnahmenTabelle } from '@/components/finanzen/EinnahmenTabelle'
import { FAHRER, type AlleFahrer } from '@/lib/fahrer'
import { formatCurrency as formatCurrencyValue } from '@/lib/format'
import type { Beitrag } from '@/types'

const mocks = vi.hoisted(() => ({ beitraege: [] as Beitrag[], create: vi.fn(), remove: vi.fn() }))
// DOM text matchers normalize the non-breaking space between CHF and the amount.
const formatCurrency = (amount: number) => formatCurrencyValue(amount).replace(/\s+/g, ' ')

vi.mock('@/hooks/useBeitraege', () => ({
  useBeitraege: (jahr: number) => ({
    beitraege: mocks.beitraege.filter(b => b.monat.startsWith(`${jahr}-`)),
    isLoading: false,
    createBeitrag: { mutate: mocks.create, isPending: false },
    deleteBeitrag: { mutate: mocks.remove, isPending: false },
  }),
}))
vi.mock('@/hooks/useGastsessions', () => ({ useGastsessions: () => ({ sessions: [], isLoading: false }) }))

function IncomeViews({ gridOnly = false }: { gridOnly?: boolean }) {
  const [jahr, setJahr] = useState(() => new Date().getFullYear())
  return <>
    <BeitraegeGrid jahr={jahr} onJahrChange={setJahr} />
    {!gridOnly && <EinnahmenTabelle jahr={jahr} onJahrChange={setJahr} />}
  </>
}

function beitrag(fahrer: AlleFahrer, monat: string, betrag = 400): Beitrag {
  return { id: `${fahrer}-${monat}-${betrag}`, fahrer, monat, betrag, notiz: null, erstellt_am: monat }
}

function paidYear(): Beitrag[] {
  return FAHRER.flatMap(fahrer => Array.from({ length: 12 }, (_, month) => month)
    .filter(month => fahrer !== 'jan' || month >= 6)
    .map(month => beitrag(fahrer, `2026-${String(month + 1).padStart(2, '0')}-01`)))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 1))
  mocks.beitraege = []
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('contribution breakdown and classification', () => {
  it('shows 12000 monthly + 1000 special = 13000 total, with matching owner cards', () => {
    mocks.beitraege = [...paidYear(), beitrag('roger', '2026-07-08', 500), beitrag('dani', '2026-07-08', 500)]
    render(<IncomeViews gridOnly />)

    const summary = screen.getByLabelText('Beitragsübersicht')
    expect(summary).toHaveTextContent(`Monatsbeiträge ${formatCurrency(12000)}· Sonderzahlungen ${formatCurrency(1000)}· Total Beiträge ${formatCurrency(13000)}`)
    expect(screen.getAllByText(formatCurrency(4800))).toHaveLength(2)
    expect(screen.getByText(formatCurrency(2400))).toBeInTheDocument()
    expect(screen.getByText('Alles bezahlt')).toBeInTheDocument()
  })

  it('hides special payments when their total is zero', () => {
    mocks.beitraege = [beitrag('roger', '2026-01-01')]
    render(<IncomeViews gridOnly />)
    const summary = screen.getByLabelText('Beitragsübersicht')
    expect(summary).toHaveTextContent(`Monatsbeiträge ${formatCurrency(400)}· Total Beiträge ${formatCurrency(400)}`)
    expect(summary).not.toHaveTextContent('Sonderzahlungen')
  })

  it('does not mark a special payment on the first as a paid monthly contribution', () => {
    vi.setSystemTime(new Date(2026, 0, 1))
    mocks.beitraege = [beitrag('roger', '2026-01-01', 500), beitrag('dani', '2026-01-01')]
    render(<IncomeViews />)

    expect(screen.getByRole('button', { name: 'Roger Jan: Ausstehend' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dani Jan: Bezahlt' })).toBeInTheDocument()
    expect(screen.getByText('1 ausstehend')).toBeInTheDocument()
    expect(screen.getByLabelText('Beitragsübersicht')).toHaveTextContent(`Monatsbeiträge ${formatCurrency(400)}· Sonderzahlungen ${formatCurrency(500)}· Total Beiträge ${formatCurrency(900)}`)

    fireEvent.change(screen.getByRole('combobox', { name: 'Nach Typ filtern' }), { target: { value: 'sonderzahlung' } })
    expect(screen.getByText('Sonderzahlung Roger')).toBeInTheDocument()
    expect(screen.queryByText('Monatsbeitrag Dani')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Nach Typ filtern' }), { target: { value: 'beitrag' } })
    expect(screen.getByText('Monatsbeitrag Dani')).toBeInTheDocument()
    expect(screen.queryByText('Sonderzahlung Roger')).not.toBeInTheDocument()
  })

  it('keeps a standard amount paid off the first in special payments in both views', () => {
    mocks.beitraege = [beitrag('roger', '2026-12-02')]
    render(<IncomeViews />)
    expect(screen.getByRole('button', { name: 'Roger Dez: Ausstehend' })).toBeInTheDocument()
    expect(screen.getByText('Sonderzahlung Roger')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Beitragsübersicht')).getByText(/Sonderzahlungen/)).toHaveTextContent(formatCurrency(400))
  })
})

describe('membership and due dates in the grid', () => {
  it('shows Jan’s derived start in 2026 and earlier years, but not in 2027', () => {
    render(<IncomeViews gridOnly />)
    expect(screen.getByText('Dabei seit Juli 2026')).toBeInTheDocument()
    const beforeStart = screen.getAllByRole('button', { name: /^Jan .*Noch nicht Mitglied$/ })
    expect(beforeStart).toHaveLength(6)
    for (const button of beforeStart) {
      expect(button).toBeDisabled()
      expect(button).toHaveTextContent('—')
    }

    fireEvent.click(screen.getByRole('button', { name: 'Vorjahr' }))
    expect(screen.getByText('Dabei seit Juli 2026')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Jan .*Noch nicht Mitglied$/ })).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Nächstes Jahr' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nächstes Jahr' }))
    expect(screen.queryByText('Dabei seit Juli 2026')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Noch nicht Mitglied/ })).not.toBeInTheDocument()
  })

  it('counts missing December records on December 1, but not before', () => {
    vi.setSystemTime(new Date(2026, 10, 30, 23, 59, 59))
    const { rerender } = render(<IncomeViews gridOnly />)
    expect(screen.getByText('27 ausstehend')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Roger Dez: Zukünftig' })).toBeInTheDocument()

    vi.setSystemTime(new Date(2026, 11, 1))
    rerender(<IncomeViews gridOnly />)
    expect(screen.getByText('30 ausstehend')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Roger Dez: Ausstehend' })).toBeInTheDocument()
  })

  it('shows the future-year badge instead of Alles bezahlt, even with advance payments', () => {
    mocks.beitraege = [beitrag('roger', '2027-01-01')]
    render(<IncomeViews gridOnly />)
    fireEvent.click(screen.getByRole('button', { name: 'Nächstes Jahr' }))
    expect(screen.getByText('Noch keine Beiträge fällig')).toBeInTheDocument()
    expect(screen.queryByText('Alles bezahlt')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Roger Jan: Bezahlt' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dani Jan: Zukünftig' })).toBeInTheDocument()
  })
})


it('shows Mär in all three owner grids and in the accessible action label', () => {
  render(<IncomeViews gridOnly />)
  expect(screen.getAllByText('Mär')).toHaveLength(3)
  expect(screen.getByRole('button', { name: 'Roger Mär: Ausstehend' })).toBeInTheDocument()
  expect(screen.queryByText('Mar')).not.toBeInTheDocument()
})
