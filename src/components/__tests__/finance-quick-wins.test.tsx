import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@testing-library/jest-dom'
import DashboardPage from '@/pages/DashboardPage'
import FinanzenPage from '@/pages/FinanzenPage'
import { AbrechnungCard } from '@/components/finanzen/AbrechnungCard'
import { formatCurrency } from '@/lib/format'
import type { Ausgabe, Beitrag, Gastsession } from '@/types'

const mocks = vi.hoisted(() => ({ ausgaben: [] as Ausgabe[], beitraege: [] as Beitrag[], sessions: [] as Gastsession[], createMany: vi.fn() }))
vi.mock('@/hooks/useAusgaben', () => ({ useAusgaben: () => ({ ausgaben: mocks.ausgaben, isLoading: false }) }))
vi.mock('@/hooks/useBeitraege', () => ({
  useBeitraege: (jahr: number) => ({
    beitraege: mocks.beitraege.filter(b => b.monat.startsWith(`${jahr}-`)), isLoading: false,
    createBeitrag: { isPending: false }, deleteBeitrag: { isPending: false },
    createBeitraege: { mutate: mocks.createMany, isPending: false },
  }),
}))
vi.mock('@/hooks/useGastsessions', () => ({ useGastsessions: () => ({ sessions: mocks.sessions, isLoading: false }) }))
vi.mock('@/hooks/useKontoberechnung', () => ({ useKontoberechnung: () => ({ data: { saldo: 1842.52 }, isLoading: false }) }))
vi.mock('@/hooks/useReservierungen', () => ({ useReservierungen: () => ({ reservierungen: [], isLoading: false }) }))
vi.mock('@/hooks/useBootStats', () => ({ useBootStats: () => ({ stats: null, isLoading: false }) }))
vi.mock('@/hooks/useNutzungslogs', () => ({ useNutzungslogs: () => ({ logs: [], isLoading: false }) }))
vi.mock('@/hooks/useFuelStats', () => ({ useFuelStats: () => ({ seasonFuelCost: 687.58, seasonFuelCount: 9, seasonFuelLiters: 363 }) }))
vi.mock('@/hooks/useChangelog', () => ({ useChangelog: () => ({ entries: [], isLoading: false }) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: [] }) }))
vi.mock('@/components/finanzen/KategorieChart', () => ({ KategorieChart: () => null }))
vi.mock('@/components/finanzen/InvoiceUpload', () => ({ InvoiceUpload: () => null }))
vi.mock('@/components/finanzen/AusgabeFormDialog', () => ({ AusgabeFormDialog: () => null }))
vi.mock('@/components/finanzen/PhoneUploadModal', () => ({ PhoneUploadModal: () => null }))
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
  BarChart: ({ data }: { data: { name: string }[] }) => <div aria-label="Monatsdiagramm">{data.map(d => <span key={d.name}>{d.name}</span>)}</div>,
  Bar: () => null, XAxis: () => null, YAxis: () => null, Tooltip: () => null, Legend: () => null,
}))

const year = new Date().getFullYear()
const currency = (value: number) => formatCurrency(value).replace(/\s+/g, ' ')
const allClear = 'Keine offenen Rückerstattungen und keine offenen Gast-Einzahlungen.'

function expense(overrides: Partial<Ausgabe> = {}): Ausgabe {
  return {
    id: 'expense', datum: `${year}-07-01`, bezeichnung: 'Service', betrag: 10168.43,
    bezahlt_von: 'bootkonto', erstattet: false, erstattet_am: null, kategorie: 'service',
    dokument_pfad: null, verarbeitungs_status: null, extraktion_daten: null,
    treibstoff_liter: null, notiz: null, erstellt_am: `${year}-07-01`, ...overrides,
  }
}
function guest(overrides: Partial<Gastsession> = {}): Gastsession {
  return {
    id: 'guest', gast_name: 'Gast', betrag: 50, bezahlt_an: 'roger', datum: `${year}-07-01`,
    auf_konto_eingezahlt: true, eingezahlt_am: null, eingezahlt_von: null, notiz: null,
    erstellt_am: `${year}-07-01`, ...overrides,
  }
}
function contribution(jahr: number, betrag: number): Beitrag {
  return { id: `${jahr}`, fahrer: 'roger', monat: `${jahr}-07-01`, betrag, notiz: null, erstellt_am: `${jahr}-07-01` }
}

beforeEach(() => {
  mocks.createMany.mockReset()
  mocks.ausgaben = [expense()]
  mocks.beitraege = [contribution(year, 400)]
  mocks.sessions = [guest()]
})
afterEach(cleanup)

describe('dashboard and financial wording', () => {
  it('labels the guest payment link Gastzahlung erfassen with the same destination and icon', () => {
    render(<MemoryRouter><DashboardPage /></MemoryRouter>)
    const action = screen.getByRole('link', { name: 'Gastsession Gastzahlung erfassen' })
    expect(action).toHaveAttribute('href', '/gastsessions')
    expect(action.querySelector('svg')).toHaveClass('lucide-user-plus')
    expect(screen.queryByText('Session buchen')).not.toBeInTheDocument()
  })

  it('keeps all dashboard currency amounts unbroken at the phone width', () => {
    const originalWidth = window.innerWidth
    window.innerWidth = 390
    try {
      // Include amounts in the open-items card as well as the summaries and recent expenses.
      mocks.ausgaben = [expense({ bezahlt_von: 'dani' })]
      mocks.sessions = [guest({ auf_konto_eingezahlt: false })]
      render(<MemoryRouter><DashboardPage /></MemoryRouter>)
      const amounts = screen.getAllByText(/^CHF\s+[\d’'.,]+$/)
      expect(amounts).toHaveLength(9)
      amounts.forEach(amount => expect(amount).toHaveClass('whitespace-nowrap'))
      expect(screen.getByText(currency(1842.52))).toHaveClass('text-lg', 'sm:text-2xl')
    } finally { window.innerWidth = originalWidth }
  })

  it('keeps the three financial summary amounts unbroken and labels March Mär in the chart', () => {
    render(<FinanzenPage />)
    for (const amount of [1842.52, 10168.43, 450]) {
      expect(screen.getAllByText(currency(amount))[0]).toHaveClass('whitespace-nowrap')
    }
    const chart = within(screen.getByLabelText('Monatsdiagramm'))
    expect(chart.getByText('Mär')).toBeInTheDocument()
    expect(chart.queryByText('Mar')).not.toBeInTheDocument()
    expect(screen.getByText(allClear)).toBeInTheDocument()
  })

  it('names only reimbursements and guest deposits in the all-clear, with the existing cutoff preserved', () => {
    mocks.beitraege = []
    mocks.ausgaben = [expense({ bezahlt_von: 'dani', datum: '2026-05-29' })]
    mocks.sessions = [guest({ auf_konto_eingezahlt: false, datum: '2026-05-29' })]
    render(<AbrechnungCard />)
    expect(screen.getByText(allClear)).toBeInTheDocument()
    expect(screen.queryByText('Keine offenen Posten — alles ausgeglichen.')).not.toBeInTheDocument()
  })

  it.each(['reimbursement', 'deposit', 'both'])('does not show the all-clear with an open %s', (kind) => {
    if (kind !== 'deposit') mocks.ausgaben = [expense({ bezahlt_von: 'roger', betrag: 50 })]
    if (kind !== 'reimbursement') mocks.sessions = [guest({ auf_konto_eingezahlt: false })]
    render(<AbrechnungCard />)
    expect(screen.queryByText(allClear)).not.toBeInTheDocument()
    const amounts = screen.getAllByText(currency(50))
    expect(amounts).toHaveLength(kind === 'both' ? 2 : 1)
    amounts.forEach(amount => expect(amount).toHaveClass('whitespace-nowrap'))
  })
})

it('uses one income year from either arrow group, including both footers and guest income', () => {
  mocks.beitraege = [contribution(year, 400), contribution(year - 1, 300)]
  mocks.sessions = [guest(), guest({ id: 'older-guest', datum: `${year - 1}-07-01`, betrag: 25 })]
  render(<FinanzenPage />)
  fireEvent.click(screen.getByRole('tab', { name: 'Einnahmen' }))
  const expectYear = (jahr: number, contributions: number, income: number) => {
    expect(screen.getAllByText(String(jahr), { exact: true })).toHaveLength(2)
    expect(screen.getByLabelText('Beitragsübersicht')).toHaveTextContent(`Total Beiträge ${currency(contributions)}`)
    const footer = screen.getByRole('table').querySelector('tfoot')!
    expect(footer).toHaveTextContent('Total Einnahmen (2 Posten)')
    expect(footer).toHaveTextContent(currency(income))
  }
  expectYear(year, 400, 450)
  // The grid changes both views.
  fireEvent.click(screen.getAllByLabelText('Vorjahr')[0])
  expectYear(year - 1, 300, 325)
  // The list changes both views, in both directions.
  fireEvent.click(screen.getAllByLabelText('Nächstes Jahr')[1])
  expectYear(year, 400, 450)
  fireEvent.click(screen.getAllByLabelText('Vorjahr')[1])
  expectYear(year - 1, 300, 325)
  fireEvent.click(screen.getAllByLabelText('Nächstes Jahr')[0])
  expectYear(year, 400, 450)
  fireEvent.click(screen.getAllByLabelText('Vorjahr')[0])
  fireEvent.click(screen.getByRole('tab', { name: 'Übersicht' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Einnahmen' }))
  expectYear(year - 1, 300, 325)
}, 15_000)

it('opens Sonderzahlung erfassen next to the income heading and switches both views to its payment year', () => {
  mocks.createMany.mockImplementation((rows: Beitrag[], options: { onSuccess: () => void }) => {
    mocks.beitraege.push(...rows.map((row, i) => ({ ...row, id: `special-${i}` })))
    options.onSuccess()
  })
  render(<FinanzenPage />)
  fireEvent.click(screen.getByRole('tab', { name: 'Einnahmen' }))
  const heading = screen.getByRole('heading', { name: 'Alle Einnahmen aufs Konto' })
  const button = within(heading.parentElement!).getByRole('button', { name: 'Sonderzahlung erfassen' })
  expect(button).toHaveClass('min-h-[44px]')
  fireEvent.click(button)
  const dialog = within(screen.getByRole('dialog', { name: 'Sonderzahlung erfassen' }))
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Roger' }))
  fireEvent.change(dialog.getByLabelText('Betrag pro Person (CHF)'), { target: { value: '628' } })
  fireEvent.change(dialog.getByLabelText('Datum'), { target: { value: `${year + 1}-12-04` } })
  fireEvent.click(dialog.getByRole('button', { name: 'Speichern' }))
  expect(mocks.createMany).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getAllByText(String(year + 1), { exact: true })).toHaveLength(2)
  expect(screen.getByText('Sonderzahlung Roger')).toBeInTheDocument()
  expect(screen.getByLabelText('Beitragsübersicht')).toHaveTextContent(`Total Beiträge ${currency(628)}`)
})
