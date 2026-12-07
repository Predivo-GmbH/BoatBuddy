import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openBeleg } from '@/lib/openBeleg'

const mocks = vi.hoisted(() => ({ storage: vi.fn(), sign: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { storage: { from: mocks.storage } } }))
vi.mock('sonner', () => ({ toast: { error: mocks.error } }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.storage.mockReturnValue({ createSignedUrl: mocks.sign })
})
afterEach(() => vi.restoreAllMocks())

describe('openBeleg', () => {
  it('opens the tab synchronously before requesting the URL, then navigates it', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    let finish!: (result: { data: { signedUrl: string }; error: null }) => void
    mocks.sign.mockImplementation(() => {
      expect(open).toHaveBeenCalledExactlyOnceWith('', '_blank')
      expect(tab.opener).toBeNull()
      return new Promise(resolve => { finish = resolve })
    })
    const opening = openBeleg('folder/invoice.pdf')
    expect(open).toHaveBeenCalledExactlyOnceWith('', '_blank')
    expect(mocks.storage).toHaveBeenCalledExactlyOnceWith('dokumente')
    expect(mocks.sign).toHaveBeenCalledExactlyOnceWith('folder/invoice.pdf', 600)
    expect(tab.location.href).toBe('')
    finish({ data: { signedUrl: 'https://example.test/signed-receipt' }, error: null })
    await opening
    expect(tab.location.href).toBe('https://example.test/signed-receipt')
    expect(tab.close).not.toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it.each(['storage error', 'missing URL', 'network error', 'navigation error'])('closes the new tab and reports %s', async kind => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    if (kind === 'network error') mocks.sign.mockRejectedValue(new Error('Network failed'))
    else if (kind === 'storage error') mocks.sign.mockResolvedValue({ data: null, error: { message: 'Denied' } })
    else if (kind === 'missing URL') mocks.sign.mockResolvedValue({ data: null, error: null })
    else {
      mocks.sign.mockResolvedValue({ data: { signedUrl: 'https://example.test/receipt' }, error: null })
      Object.defineProperty(tab.location, 'href', { set: () => { throw new Error('Navigation failed') } })
    }
    await openBeleg('invoice.pdf')
    expect(tab.close).toHaveBeenCalledOnce()
    expect(mocks.error).toHaveBeenCalledExactlyOnceWith('Beleg konnte nicht geöffnet werden')
  })

  it.each(['blocked', 'throws'])('reports a tab that %s without requesting a URL', async kind => {
    const open = vi.spyOn(window, 'open')
    if (kind === 'blocked') open.mockReturnValue(null)
    else open.mockImplementation(() => { throw new Error('Browser error') })
    await openBeleg('invoice.pdf')
    expect(mocks.sign).not.toHaveBeenCalled()
    expect(mocks.error).toHaveBeenCalledExactlyOnceWith('Beleg konnte nicht geöffnet werden')
  })
})
