import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@testing-library/jest-dom'
import BootPage from '@/pages/BootPage'

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(), update: vi.fn(), eq: vi.fn(),
  config: { id: 'config', boot_marktwert: 55000, bewertung_datum: '2021-09-05', kuendigungsfrist_monate: 6, beitrag_pro_monat: 400 },
  owners: ['roger', 'dani', 'jan'].map((fahrer, i) => ({
    id: fahrer, fahrer, anteil_prozent: i === 2 ? 33.34 : 33.33,
    einstieg_datum: '2026-07-01', notiz: 'Unverändert', erstellt_am: '2026-07-01',
  })),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const result = () => ({ data: table === 'eigentuemer' ? mocks.owners : mocks.config, error: null })
      const query = {
        order: () => query,
        limit: () => query,
        maybeSingle: async () => result(),
        then: (resolve: (value: ReturnType<typeof result>) => void) => Promise.resolve(result()).then(resolve),
      }
      return { select: () => query, upsert: mocks.upsert, update: mocks.update }
    },
  },
}))
vi.mock('@/hooks/useBootStats', () => ({ useBootStats: () => ({ stats: null }) }))
vi.mock('@/hooks/useWartung', () => ({ useWartung: () => ({ wartungen: [] }) }))
vi.mock('@/hooks/useGentlemanRules', () => ({ useGentlemanRules: () => ({ rules: [] }) }))

let client: QueryClient
beforeEach(() => {
  vi.clearAllMocks()
  mocks.upsert.mockResolvedValue({ error: null })
  mocks.eq.mockResolvedValue({ error: null })
  mocks.update.mockReturnValue({ eq: mocks.eq })
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
})
afterEach(() => { cleanup(); client.clear() })

async function openEditor(tab?: string) {
  render(<QueryClientProvider client={client}><BootPage /></QueryClientProvider>)
  if (tab) fireEvent.click(screen.getByRole('tab', { name: new RegExp(tab) }))
  fireEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }))
}

function setShares(shares: string[]) {
  screen.getAllByRole('spinbutton', { name: 'Anteil (%)' }).forEach((input, i) => {
    fireEvent.change(input, { target: { value: shares[i] } })
  })
}

describe('saving all ownership shares', () => {
  it.each([
    [['30', '30', '30'], '90.00'],
    [['40', '40', '40'], '120.00'],
    [['33.33', '33.33', '33.23'], '99.89'],
    [['33.33', '33.33', '33.45'], '100.11'],
  ])('blocks an invalid total for %j without making a request', async (shares, total) => {
    await openEditor()
    setShares(shares)
    expect(screen.getByText(`Die Anteile müssen zusammen 100 % ergeben (aktuell ${total} %).`)).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Speichern' })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(mocks.upsert).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it.each([
    ['33.33', '33.33', '33.34'],
    ['33.3', '33.3', '33.3'],
    ['33.33', '33.33', '33.44'],
  ])('saves %s + %s + %s as one set (a column update per owner, never an insert), incl. the tolerance boundary', async (...shares) => {
    await openEditor()
    setShares(shares)
    fireEvent.change(screen.getAllByLabelText('Einstieg')[0], { target: { value: '2026-06-30' } })
    const save = screen.getByRole('button', { name: 'Speichern' })
    expect(save).toBeEnabled()
    fireEvent.click(save)
    await screen.findByRole('button', { name: 'Bearbeiten' })
    // Members hold only UPDATE on eigentuemer (migrations 033/034), so an upsert would be refused live.
    expect(mocks.upsert).not.toHaveBeenCalled()
    expect(mocks.update).toHaveBeenCalledTimes(mocks.owners.length)
    mocks.owners.forEach((owner, i) => {
      expect(mocks.update).toHaveBeenNthCalledWith(i + 1, {
        anteil_prozent: Number(shares[i]),
        einstieg_datum: i === 0 ? '2026-06-30' : owner.einstieg_datum,
      })
      expect(mocks.eq).toHaveBeenNthCalledWith(i + 1, 'id', owner.id)
    })
  })

  it.each([['', '50', '50'], ['-1', '50', '51'], ['101', '0', '-1']])('still rejects invalid individual shares %j', async (...shares) => {
    await openEditor()
    setShares(shares)
    const save = screen.getByRole('button', { name: 'Speichern' })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(mocks.upsert).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('keeps the entire draft open if saving a row fails', async () => {
    mocks.eq.mockResolvedValueOnce({ error: { message: 'Save failed' } })
    await openEditor()
    setShares(['40', '30', '30'])
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(mocks.owners.length))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled())
    expect(screen.getAllByRole('spinbutton')[0]).toHaveValue(40)
    expect(screen.queryByRole('button', { name: 'Bearbeiten' })).not.toBeInTheDocument()
  })
})

describe('valuation date', () => {
  it.each([
    ['Kündigungsfrist (Monate)', '12'],
    ['Beitrag / Monat (CHF)', '450'],
    ['Aktueller Marktwert (CHF)', '55000.00'],
  ])('preserves the valuation date when changing %s without changing the value', async (label, value) => {
    await openEditor('Abrechnung')
    fireEvent.change(screen.getByRole('spinbutton', { name: label }), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await screen.findByRole('button', { name: 'Bearbeiten' })
    expect(mocks.update).toHaveBeenCalledTimes(1)
    const fields = mocks.update.mock.calls[0][0]
    expect(fields).not.toHaveProperty('bewertung_datum')
    expect(fields.boot_marktwert).toBe(55000)
    expect(fields.kuendigungsfrist_monate).toBe(label.startsWith('Kündigung') ? 12 : 6)
    expect(fields.beitrag_pro_monat).toBe(label.startsWith('Beitrag') ? 450 : 400)
    expect(screen.getByText('Stand 05.09.2021')).toBeInTheDocument()
  })

  it('sets today as the valuation date only when the market value changes', async () => {
    await openEditor('Abrechnung')
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Aktueller Marktwert (CHF)' }), { target: { value: '56000' } })
    const today = new Date().toISOString().slice(0, 10)
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      boot_marktwert: 56000, bewertung_datum: today,
    })))
    expect(mocks.eq).toHaveBeenCalledWith('id', 'config')
  })
})
