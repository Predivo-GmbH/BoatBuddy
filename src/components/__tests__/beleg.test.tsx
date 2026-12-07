import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import { AusgabenTabelle } from '@/components/finanzen/AusgabenTabelle'
import { AusgabeFormDialog } from '@/components/finanzen/AusgabeFormDialog'
import type { Ausgabe } from '@/types'

const mocks = vi.hoisted(() => ({
  ausgaben: [] as Ausgabe[], storage: vi.fn(), sign: vi.fn(), removeReceipt: vi.fn(), error: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { storage: { from: mocks.storage } } }))
vi.mock('sonner', () => ({ toast: { error: mocks.error } }))
vi.mock('@/hooks/useAusgaben', () => ({
  useAusgaben: () => ({ ausgaben: mocks.ausgaben, isLoading: false,
    createAusgabe: { isPending: false }, updateAusgabe: { isPending: false }, deleteAusgabe: { isPending: false },
  }),
}))
vi.mock('@/lib/extractInvoice', () => ({ removeReceipt: mocks.removeReceipt }))

function expense(id: string, path: string | null): Ausgabe {
  return {
    id, bezeichnung: id, betrag: 628, kategorie: 'bootsplatz', datum: '2026-12-02', bezahlt_von: 'bootkonto',
    erstattet: false, erstattet_am: null, dokument_pfad: path, verarbeitungs_status: null,
    extraktion_daten: null, treibstoff_liter: null, notiz: null, erstellt_am: '2026-12-07',
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.ausgaben = [expense('Bootsplatz Miete', 'receipts/bootsplatz.pdf'), expense('Service', null)]
  mocks.storage.mockReturnValue({ createSignedUrl: mocks.sign })
  mocks.sign.mockResolvedValue({ data: { signedUrl: 'https://example.test/receipt' }, error: null })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('Beleg öffnen', () => {
  it('offers a 44 px receipt action only with a stored document, before edit, and signs that path', async () => {
    const tab = { location: { href: '' }, opener: {}, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    render(<AusgabenTabelle />)
    const button = screen.getByRole('button', { name: 'Beleg öffnen: Bootsplatz Miete' })
    expect(button).toHaveAttribute('title', 'Beleg öffnen: Bootsplatz Miete')
    expect(button).toHaveClass('min-h-[44px]', 'min-w-[44px]')
    expect(button.nextElementSibling).toHaveAttribute('aria-label', 'Bootsplatz Miete bearbeiten')
    const noDocument = screen.getByText('Service', { selector: 'td.font-medium' }).closest('tr')!
    expect(within(noDocument).queryByRole('button', { name: /Beleg öffnen/ })).not.toBeInTheDocument()
    expect(within(noDocument).getAllByRole('cell')).toHaveLength(7)
    fireEvent.click(button)
    expect(open).toHaveBeenCalledExactlyOnceWith('', '_blank')
    expect(mocks.storage).toHaveBeenCalledWith('dokumente')
    expect(mocks.sign).toHaveBeenCalledExactlyOnceWith('receipts/bootsplatz.pdf', 600)
    await waitFor(() => expect(tab.location.href).toBe('https://example.test/receipt'))
  })

  it('opens the existing document from the edit dialog, without deleting it on close', async () => {
    const tab = { location: { href: '' }, opener: {}, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    render(<AusgabenTabelle />)
    fireEvent.click(screen.getByRole('button', { name: 'Bootsplatz Miete bearbeiten' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Ausgabe bearbeiten' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Beleg öffnen' }))
    expect(mocks.sign).toHaveBeenCalledExactlyOnceWith('receipts/bootsplatz.pdf', 600)
    await waitFor(() => expect(tab.location.href).toBe('https://example.test/receipt'))
    fireEvent.click(dialog.getByRole('button', { name: 'Abbrechen' }))
    expect(mocks.removeReceipt).not.toHaveBeenCalled()
  })

  it('has no receipt link in edit mode without a document', () => {
    render(<AusgabeFormDialog editAusgabe={mocks.ausgaben[1]} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Beleg öffnen' })).not.toBeInTheDocument()
  })
})
