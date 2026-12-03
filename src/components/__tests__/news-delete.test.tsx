import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import NeuigkeitenPage from '@/pages/NeuigkeitenPage'
import type { ChangelogEntry } from '@/types'

const mocks = vi.hoisted(() => ({ entries: [] as ChangelogEntry[], remove: vi.fn() }))
vi.mock('@/hooks/useChangelog', () => ({
  useChangelog: () => ({
    entries: mocks.entries,
    isLoading: false,
    addEntry: { mutate: vi.fn(), isPending: false },
    updateEntry: { mutate: vi.fn(), isPending: false },
    deleteEntry: { mutate: mocks.remove, isPending: false },
  }),
}))

function entry(quelle_typ: string | null, quelle_id: string | null = 'source-id'): ChangelogEntry {
  return {
    id: 'news-id', quelle_typ, quelle_id, datum: '2022-07-08',
    titel: 'Ausgabe: Treibstoff - CHF 92.00', beschreibung: null,
    kategorie: 'daten', erstellt_am: '2022-07-09T10:00:00Z',
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})
afterEach(cleanup)

describe('news deletion confirmation', () => {
  it('offers visible 44 px edit and delete controls on phones, with desktop hover reveal', () => {
    mocks.entries = [entry(null, null)]
    render(<NeuigkeitenPage />)
    const edit = screen.getByRole('button', { name: 'Eintrag bearbeiten' })
    const remove = screen.getByRole('button', { name: 'Eintrag löschen' })
    for (const button of [edit, remove]) {
      expect(button).toHaveClass('min-h-[44px]', 'min-w-[44px]')
      expect(button.parentElement).toHaveClass('opacity-100', 'md:opacity-0', 'md:group-hover:opacity-100', 'md:focus-within:opacity-100')
      expect(button.parentElement).not.toHaveClass('opacity-0')
    }
    fireEvent.click(edit)
    expect(screen.getByDisplayValue(mocks.entries[0].titel)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Eintrag löschen' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it.each([
    ['nutzungslog', 'Damit wird auch die zugehörige Fahrt aus dem Nutzungslog gelöscht.', 'Eintrag und Fahrt löschen'],
    ['ausgabe', 'Damit wird auch die zugehörige Ausgabe gelöscht.', 'Eintrag und Ausgabe löschen'],
    ['reservierung', 'Damit wird auch die zugehörige Reservierung gelöscht.', 'Eintrag und Reservierung löschen'],
    ['erstattung', 'Damit wird die Rückerstattung der Ausgabe rückgängig gemacht (wieder als offen markiert).', 'Eintrag löschen und Rückerstattung zurücknehmen'],
  ])('describes the %s consequence and confirms only the selected entry', (source, description, label) => {
    mocks.entries = [entry(source)]
    render(<NeuigkeitenPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Eintrag löschen' }))
    const dialog = screen.getByRole('dialog', { name: 'Eintrag löschen' })
    expect(dialog).toHaveTextContent(`${description} Eintrag vom 08.07.2022: „Ausgabe: Treibstoff - CHF 92.00“.`)
    expect(mocks.remove).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: label }))
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('news-id', expect.objectContaining({ onSuccess: expect.any(Function) }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each([
    [null, null],
    ['unknown', 'source-id'],
    ['constructor', 'source-id'],
    ['ausgabe', null],
  ])('keeps the original generic text/button for source %s with ID %s', (source, sourceId) => {
    mocks.entries = [entry(source, sourceId)]
    render(<NeuigkeitenPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Eintrag löschen' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Soll dieser Eintrag wirklich gelöscht werden?')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Löschen', exact: true })).toBeInTheDocument()
    expect(dialog).not.toHaveTextContent('Eintrag vom')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(mocks.remove).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('updates the consequence after cancelling and selecting a different source', () => {
    mocks.entries = [entry('ausgabe'), { ...entry('erstattung'), id: 'refund-news' }]
    render(<NeuigkeitenPage />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Eintrag löschen' })[0])
    expect(screen.getByRole('button', { name: 'Eintrag und Ausgabe löschen' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Eintrag löschen' })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Eintrag löschen und Rückerstattung zurücknehmen' }))
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('refund-news', expect.any(Object))
  })
})
