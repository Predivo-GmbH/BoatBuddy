import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { useBeitraege } from '@/hooks/useBeitraege'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { FAHRER, FAHRER_LABELS, type Fahrer } from '@/lib/fahrer'
import { todayISO } from '@/lib/format'

interface SonderzahlungFormDialogProps {
  jahr: number
  onJahrChange: (jahr: number) => void
  onClose: () => void
}

export function SonderzahlungFormDialog({ jahr, onJahrChange, onClose }: SonderzahlungFormDialogProps) {
  const [personen, setPersonen] = useState<Fahrer[]>([])
  const [betrag, setBetrag] = useState('')
  const [datum, setDatum] = useState(todayISO)
  const [notiz, setNotiz] = useState('')
  const { createBeitraege } = useBeitraege(jahr)
  const isPending = createBeitraege.isPending
  const trapRef = useFocusTrap<HTMLDivElement>(true)
  const isFirstOfMonth = datum.endsWith('-01')
  const betragNum = Number(betrag)
  const isValid = personen.length > 0 && Number.isFinite(betragNum) && betragNum > 0
    && /^\d+(\.\d{1,2})?$/.test(betrag) && /^\d{4}-\d{2}-\d{2}$/.test(datum) && !isFirstOfMonth

  const close = useCallback(() => {
    if (!isPending) onClose()
  }, [isPending, onClose])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [close])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!isValid || isPending) return
    const rows = FAHRER.filter(fahrer => personen.includes(fahrer)).map(fahrer => ({
      fahrer, betrag: betragNum, monat: datum, notiz: notiz.trim() || undefined,
    }))
    createBeitraege.mutate(rows, {
      onSuccess: () => {
        toast.success(rows.length === 1 ? 'Sonderzahlung gespeichert' : `${rows.length} Sonderzahlungen gespeichert`)
        const paymentYear = Number(datum.slice(0, 4))
        if (paymentYear !== jahr) onJahrChange(paymentYear)
        onClose()
      },
      // A failed save already shows the shared notice (MutationCache, lib/query-client.ts);
      // the dialog stays open with every value so nothing typed is lost.
    })
  }

  return createPortal(
    <div
      onClick={e => { if (e.target === e.currentTarget) close() }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        ref={trapRef}
        role="dialog"
        data-gate-a="SonderzahlungFormDialog"
        aria-modal="true"
        aria-labelledby="sonderzahlung-dialog-title"
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl animate-in zoom-in-95 duration-200"
      >
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
          <fieldset disabled={isPending} className="contents">
            <div className="min-h-0 max-h-[calc(100dvh-8rem)] flex-1 overflow-y-auto p-6">
              <div className="mb-6 flex items-center justify-between">
                <h2 id="sonderzahlung-dialog-title" className="text-lg font-semibold">Sonderzahlung erfassen</h2>
                <button type="button" onClick={close} aria-label="Schliessen"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-4">
                <fieldset aria-describedby={personen.length === 0 ? 'sonderzahlung-personen-error' : undefined}>
                  <legend className="mb-1.5 text-sm font-medium">Bezahlt von</legend>
                  <div className="flex flex-wrap gap-x-4">
                    {FAHRER.map(fahrer => (
                      <label key={fahrer} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" checked={personen.includes(fahrer)}
                          onChange={e => setPersonen(current => e.target.checked ? [...current, fahrer] : current.filter(p => p !== fahrer))}
                          className="h-4 w-4 accent-accent" />
                        {FAHRER_LABELS[fahrer]}
                      </label>
                    ))}
                  </div>
                  {personen.length === 0 && <p id="sonderzahlung-personen-error" className="mt-1 text-xs text-muted-foreground">Bitte mindestens eine Person wählen.</p>}
                </fieldset>
                <div>
                  <label htmlFor="sonderzahlung-betrag" className="mb-1.5 block text-sm font-medium">Betrag pro Person (CHF)</label>
                  <input id="sonderzahlung-betrag" type="number" min="0.01" step="0.01" required
                    value={betrag} onChange={e => setBetrag(e.target.value)} placeholder="0.00"
                    className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm transition-colors focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label htmlFor="sonderzahlung-datum" className="mb-1.5 block text-sm font-medium">Datum</label>
                  <input id="sonderzahlung-datum" type="date" required value={datum} onChange={e => setDatum(e.target.value)}
                    aria-invalid={isFirstOfMonth} aria-describedby={isFirstOfMonth ? 'sonderzahlung-datum-error' : undefined}
                    className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm transition-colors focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring" />
                  {isFirstOfMonth && <p id="sonderzahlung-datum-error" className="mt-1 text-xs text-destructive">Am 1. eines Monats werden die Monatsbeiträge gebucht – bitte ein anderes Datum wählen.</p>}
                </div>
                <div>
                  <label htmlFor="sonderzahlung-notiz" className="mb-1.5 block text-sm font-medium">Notiz</label>
                  <input id="sonderzahlung-notiz" value={notiz} onChange={e => setNotiz(e.target.value)} placeholder="z. B. Bootsplatz Miete 2027"
                    className="min-h-[44px] w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm transition-colors focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
              </div>
            </div>
            <div className="flex shrink-0 justify-end gap-3 border-t border-border bg-card p-4">
              <button type="button" onClick={close}
                className="min-h-[44px] rounded-lg px-4 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">Abbrechen</button>
              <button type="submit" disabled={!isValid || isPending}
                className="min-h-[44px] rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground shadow-sm transition-colors hover:bg-accent/90 disabled:opacity-50">Speichern</button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>,
    document.body,
  )
}
