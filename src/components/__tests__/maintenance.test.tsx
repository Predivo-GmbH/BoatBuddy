import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import BootPage from '@/pages/BootPage'
import type { Wartung } from '@/types'

const mocks = vi.hoisted(() => ({ wartungen: [] as Wartung[], isLoading: false }))
vi.mock('@/hooks/useWartung', () => ({
  useWartung: () => ({
    ...mocks,
    addWartung: { mutate: vi.fn(), isPending: false },
    toggleWartung: { mutate: vi.fn(), isPending: false },
    deleteWartung: { mutate: vi.fn(), isPending: false },
  }),
}))
vi.mock('@/hooks/useEigentuemer', () => ({
  useEigentuemer: () => ({ eigentuemer: [], isLoading: false, updateEigentuemer: { isPending: false } }),
}))
vi.mock('@/hooks/useAbrechnung', () => ({ useAbrechnung: () => ({ config: null }) }))
vi.mock('@/hooks/useBootStats', () => ({ useBootStats: () => ({ stats: null }) }))
vi.mock('@/hooks/useGentlemanRules', () => ({ useGentlemanRules: () => ({ rules: [] }) }))

function task(erledigt: boolean): Wartung {
  return {
    id: 'maintenance-id', bezeichnung: 'Ölwechsel', erledigt,
    erledigt_am: erledigt ? '2026-07-08' : null, intervall_monate: null,
    naechstes_datum: null, zustaendig: null, notiz: null, erstellt_am: '2026-07-01',
  }
}

function openMaintenance() {
  render(<BootPage />)
  fireEvent.click(screen.getByRole('tab', { name: /Wartung/ }))
}

beforeEach(() => {
  mocks.wartungen = []
  mocks.isLoading = false
})
afterEach(cleanup)

describe('maintenance status', () => {
  it('says no maintenance has been recorded when the entire list is empty', () => {
    openMaintenance()
    expect(screen.getByText('Noch keine Wartung erfasst')).toBeInTheDocument()
    expect(screen.queryByText('Alle Aufgaben erledigt')).not.toBeInTheDocument()
  })

  it('says all tasks are complete only when completed records exist', () => {
    mocks.wartungen = [task(true)]
    openMaintenance()
    expect(screen.getByText('Alle Aufgaben erledigt')).toBeInTheDocument()
    expect(screen.getByText('Erledigt (1)')).toBeInTheDocument()
    expect(screen.getByText('Ölwechsel')).toBeInTheDocument()
    expect(screen.queryByText('Noch keine Wartung erfasst')).not.toBeInTheDocument()
  })

  it('shows pending tasks without either empty-state message', () => {
    mocks.wartungen = [task(false)]
    openMaintenance()
    expect(screen.getByRole('button', { name: 'Ölwechsel als erledigt markieren' })).toBeInTheDocument()
    expect(screen.queryByText('Noch keine Wartung erfasst')).not.toBeInTheDocument()
    expect(screen.queryByText('Alle Aufgaben erledigt')).not.toBeInTheDocument()
  })

  it('does not announce an empty or completed list while loading', () => {
    mocks.isLoading = true
    openMaintenance()
    expect(screen.queryByText('Noch keine Wartung erfasst')).not.toBeInTheDocument()
    expect(screen.queryByText('Alle Aufgaben erledigt')).not.toBeInTheDocument()
  })
})
