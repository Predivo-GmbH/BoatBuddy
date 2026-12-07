import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import { SonderzahlungFormDialog } from '@/components/finanzen/SonderzahlungFormDialog'
import { EinnahmenTabelle } from '@/components/finanzen/EinnahmenTabelle'
import { todayISO, formatCurrency } from '@/lib/format'
import type { Beitrag, Gastsession } from '@/types'

const mocks = vi.hoisted(() => ({
  beitraege: [] as Beitrag[], sessions: [] as Gastsession[],
  from: vi.fn(), insert: vi.fn(), remove: vi.fn(), success: vi.fn(), error: vi.fn(), close: vi.fn(), year: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }))
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }))
vi.mock('@/hooks/useGastsessions', () => ({ useGastsessions: () => ({ sessions: mocks.sessions, isLoading: false }) }))

let client: QueryClient

function Income({ initialYear = 2026, showDialog = true }: { initialYear?: number; showDialog?: boolean }) {
  const [jahr, setJahr] = useState(initialYear)
  const [open, setOpen] = useState(showDialog)
  const onJahrChange = (year: number) => { mocks.year(year); setJahr(year) }
  return <>
    <EinnahmenTabelle jahr={jahr} onJahrChange={onJahrChange} />
    {open && <SonderzahlungFormDialog jahr={jahr} onJahrChange={onJahrChange} onClose={() => { mocks.close(); setOpen(false) }} />}
  </>
}

function renderIncome(props: { initialYear?: number; showDialog?: boolean } = {}) {
  return render(<QueryClientProvider client={client}><Income {...props} /></QueryClientProvider>)
}

function fillPayment(names = ['Roger', 'Dani', 'Jan'], date = '2026-12-04') {
  for (const name of names) fireEvent.click(screen.getByRole('checkbox', { name }))
  fireEvent.change(screen.getByLabelText('Betrag pro Person (CHF)'), { target: { value: '628' } })
  fireEvent.change(screen.getByLabelText('Datum'), { target: { value: date } })
  fireEvent.change(screen.getByLabelText('Notiz'), { target: { value: 'Bootsplatz Miete 2027' } })
}

beforeEach(() => {
  vi.resetAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  mocks.beitraege = []
  mocks.sessions = []
  mocks.insert.mockImplementation(async (rows: Omit<Beitrag, 'id' | 'erstellt_am'>[]) => {
    mocks.beitraege.push(...rows.map((row, i) => ({ ...row, id: `new-${i}`, erstellt_am: '2026-12-07' })))
    return { error: null }
  })
  mocks.remove.mockImplementation(async (_column: string, id: string) => {
    mocks.beitraege = mocks.beitraege.filter(b => b.id !== id)
    return { error: null }
  })
  mocks.from.mockImplementation(() => {
    let start = ''
    let end = ''
    const query = {
      select: () => query,
      gte: (_column: string, value: string) => { start = value; return query },
      lte: (_column: string, value: string) => { end = value; return query },
      order: async () => ({ data: mocks.beitraege.filter(b => b.monat >= start && b.monat <= end), error: null }),
      insert: mocks.insert,
      delete: () => ({ eq: mocks.remove }),
    }
    return query
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
})

describe('Sonderzahlung erfassen', () => {
  it('starts with today and no selected people, and refuses an empty person set', () => {
    renderIncome()
    expect(screen.getByLabelText('Datum')).toHaveValue(todayISO())
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
    screen.getAllByRole('checkbox').forEach(box => expect(box).not.toBeChecked())
    fillPayment([])
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('Datum').closest('form')!)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it.each(['2026-12-01', ''])('refuses invalid date %s even on direct submit', date => {
    renderIncome()
    fillPayment(['Roger'], date)
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()
    if (date) {
      expect(screen.getByLabelText('Datum')).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByText('Am 1. eines Monats werden die Monatsbeiträge gebucht – bitte ein anderes Datum wählen.')).toBeInTheDocument()
    }
    fireEvent.submit(screen.getByLabelText('Datum').closest('form')!)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it.each(['', '0', '-1', '628.001'])('refuses invalid amount %s', amount => {
    renderIncome()
    fillPayment(['Roger'])
    fireEvent.change(screen.getByLabelText('Betrag pro Person (CHF)'), { target: { value: amount } })
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('Datum').closest('form')!)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('inserts all three payments in ONE request, invalidates totals and shows the notes in the refreshed list', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    renderIncome()
    fillPayment()
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('3 Sonderzahlungen gespeichert'))
    expect(mocks.from).toHaveBeenCalledWith('beitraege')
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith(['roger', 'dani', 'jan'].map(fahrer => ({
      fahrer, betrag: 628, monat: '2026-12-04', notiz: 'Bootsplatz Miete 2027',
    })))
    for (const key of ['beitraege', 'beitraege-months', 'kontoberechnung', 'changelog']) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [key] })
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    for (const name of ['Roger', 'Dani', 'Jan']) {
      expect(await screen.findByText(`Sonderzahlung ${name} · Bootsplatz Miete 2027`)).toBeInTheDocument()
    }
    expect(screen.getByText(formatCurrency(1884).replace(/\s+/g, ' '))).toBeInTheDocument()
    expect(mocks.year).not.toHaveBeenCalled()
  })

  it('uses the singular toast and switches the shared year to the payment year', async () => {
    renderIncome({ initialYear: 2025 })
    fillPayment(['Roger'])
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Sonderzahlung gespeichert'))
    expect(mocks.year).toHaveBeenCalledExactlyOnceWith(2026)
    expect(await screen.findByText('Sonderzahlung Roger · Bootsplatz Miete 2027')).toBeInTheDocument()
  })

  it('keeps every value and the dialog open on failure, then allows retry', async () => {
    mocks.insert.mockResolvedValueOnce({ error: { message: 'Insert failed' } })
    renderIncome()
    fillPayment()
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(mocks.insert).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Speichern' })).not.toBeDisabled())
    // One notice only: the shared MutationCache notice, no second toast from the dialog.
    expect(mocks.error).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    screen.getAllByRole('checkbox').forEach(box => expect(box).toBeChecked())
    expect(screen.getByLabelText('Betrag pro Person (CHF)')).toHaveValue(628)
    expect(screen.getByLabelText('Datum')).toHaveValue('2026-12-04')
    expect(screen.getByLabelText('Notiz')).toHaveValue('Bootsplatz Miete 2027')
    expect(mocks.close).not.toHaveBeenCalled()
    expect(mocks.year).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('3 Sonderzahlungen gespeichert'))
    expect(mocks.insert).toHaveBeenCalledTimes(2)
  })

  it('prevents duplicate saves and dismissal while saving, with an optional note', async () => {
    let finish!: (result: { error: null }) => void
    mocks.insert.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    renderIncome()
    fillPayment(['Roger'])
    fireEvent.change(screen.getByLabelText('Notiz'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Abbrechen' })).toBeDisabled()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    fireEvent.submit(screen.getByLabelText('Datum').closest('form')!)
    expect(mocks.close).not.toHaveBeenCalled()
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith([{ fahrer: 'roger', betrag: 628, monat: '2026-12-04', notiz: undefined }])
    finish({ error: null })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('Sonderzahlung löschen', () => {
  beforeEach(() => {
    mocks.beitraege = [
      { id: 'special', fahrer: 'roger', betrag: 628, monat: '2026-12-04', notiz: 'Bootsplatz Miete 2027', erstellt_am: '2026-12-07' },
      { id: 'monthly', fahrer: 'dani', betrag: 400, monat: '2026-12-01', notiz: 'Monthly note', erstellt_am: '2026-12-01' },
      { id: 'off-first', fahrer: 'jan', betrag: 400, monat: '2026-12-04', notiz: null, erstellt_am: '2026-12-04' },
    ]
    mocks.sessions = [{ id: 'guest', gast_name: 'Gast', datum: '2026-12-04', betrag: 50, bezahlt_an: 'roger', auf_konto_eingezahlt: true, eingezahlt_am: null, eingezahlt_von: null, notiz: null, erstellt_am: '2026-12-04' }]
  })

  it('shows notes after the special-payment name, and delete buttons only on special payments', async () => {
    renderIncome({ showDialog: false })
    expect(await screen.findByText('Sonderzahlung Roger · Bootsplatz Miete 2027')).toBeInTheDocument()
    expect(screen.getByText('Monatsbeitrag Dani')).toBeInTheDocument()
    expect(screen.queryByText(/Monthly note/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /löschen$/ })).toHaveLength(2)
    for (const name of ['Roger', 'Jan']) {
      expect(screen.getByRole('button', { name: `Sonderzahlung ${name} vom 04.12.2026 löschen` })).toHaveClass('min-h-[44px]', 'min-w-[44px]')
    }
    for (const text of ['Monatsbeitrag Dani', 'Gast-Session: Gast']) {
      expect(within(screen.getByText(text).closest('tr')!).queryByRole('button')).not.toBeInTheDocument()
    }
  })

  it('asks with the exact question texts, supports cancel, then deletes and refreshes', async () => {
    renderIncome({ showDialog: false })
    const remove = await screen.findByRole('button', { name: 'Sonderzahlung Roger vom 04.12.2026 löschen' })
    fireEvent.click(remove)
    expect(screen.getByRole('dialog', { name: 'Sonderzahlung entfernen?' })).toHaveTextContent(`Sonderzahlung von Roger über ${formatCurrency(628).replace(/\s+/g, ' ')} vom 04.12.2026 löschen?`)
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(mocks.remove).not.toHaveBeenCalled()
    fireEvent.click(remove)
    fireEvent.click(screen.getByRole('button', { name: 'Entfernen' }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Sonderzahlung entfernt'))
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('id', 'special')
    await waitFor(() => expect(screen.queryByText('Sonderzahlung Roger · Bootsplatz Miete 2027')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Monatsbeitrag Dani')).toBeInTheDocument()
  })
})
