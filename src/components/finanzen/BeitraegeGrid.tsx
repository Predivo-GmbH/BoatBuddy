import { useState } from 'react'
import { useBeitraege } from '@/hooks/useBeitraege'
import { FAHRER, FAHRER_LABELS, FAHRER_FARBEN, type Fahrer } from '@/lib/fahrer'
import { formatCurrency, formatMonat } from '@/lib/format'
import { FAHRER_START, getMonatsbeitragBetrag, isMonatsbeitrag, isBeforeStart, isBeitragFaellig } from '@/lib/beitraege'
import { cn } from '@/lib/utils'
import { Check, X, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'

const MONATE = [
  'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun',
  'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez',
]

interface BeitraegeGridProps {
  jahr: number
  onJahrChange: (jahr: number) => void
}

export function BeitraegeGrid({ jahr, onJahrChange }: BeitraegeGridProps) {
  const { beitraege, isLoading, createBeitrag, deleteBeitrag } = useBeitraege(jahr)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null)
  const monatsbeitraege = beitraege.filter(isMonatsbeitrag)

  const getBeitrag = (fahrer: Fahrer, monatIdx: number) => {
    const monatStr = `${jahr}-${String(monatIdx + 1).padStart(2, '0')}-01`
    return monatsbeitraege.find(b => b.fahrer === fahrer && b.monat === monatStr)
  }

  const mutating = createBeitrag.isPending || deleteBeitrag.isPending

  const handleToggle = (fahrer: Fahrer, monatIdx: number) => {
    const existing = getBeitrag(fahrer, monatIdx)

    if (existing) {
      setDeleteTarget({
        id: existing.id,
        label: `${FAHRER_LABELS[fahrer]} – ${MONATE[monatIdx]} ${jahr}`,
      })
    } else {
      const monatStr = `${jahr}-${String(monatIdx + 1).padStart(2, '0')}-01`
      createBeitrag.mutate(
        { fahrer, betrag: getMonatsbeitragBetrag(jahr), monat: monatStr },
        {
          onSuccess: () => toast.success(`Beitrag für ${FAHRER_LABELS[fahrer]} – ${MONATE[monatIdx]} markiert`),
        },
      )
    }
  }

  if (isLoading) {
    return <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
  }

  const now = new Date()
  const hasDueMonths = FAHRER.some(fahrer =>
    Array.from({ length: 12 }, (_, month) => isBeitragFaellig(fahrer, jahr, month, now)).some(Boolean)
  )
  const monatTotal = monatsbeitraege.reduce((sum, b) => sum + Number(b.betrag), 0)
  const sonderTotal = beitraege.filter(b => !isMonatsbeitrag(b)).reduce((sum, b) => sum + Number(b.betrag), 0)
  const outstandingCount = FAHRER.reduce((total, fahrer) => {
    for (let m = 0; m < 12; m++) {
      if (isBeitragFaellig(fahrer, jahr, m, now) && !getBeitrag(fahrer, m)) {
        total++
      }
    }
    return total
  }, 0)

  return (
    <div className="space-y-4">
      {/* Year selector + outstanding badge */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => onJahrChange(jahr - 1)}
          className="min-h-[44px] min-w-[44px] rounded-lg p-2 transition-colors hover:bg-muted flex items-center justify-center"
          aria-label="Vorjahr"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="min-w-[4rem] text-center text-lg font-semibold tabular-nums">{jahr}</span>
        <button
          onClick={() => onJahrChange(jahr + 1)}
          className="min-h-[44px] min-w-[44px] rounded-lg p-2 transition-colors hover:bg-muted flex items-center justify-center"
          aria-label="Nächstes Jahr"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
        <span
          className={cn(
            'ml-auto inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
            outstandingCount > 0
              ? 'bg-destructive/15 text-destructive'
              : 'bg-success/15 text-success'
          )}
        >
          {!hasDueMonths ? 'Noch keine Beiträge fällig' : outstandingCount > 0 ? `${outstandingCount} ausstehend` : 'Alles bezahlt'}
        </span>
      </div>

      {/* Grid — card layout per driver */}
      <div className="space-y-4">
        {FAHRER.map(fahrer => {
          const total = Array.from({ length: 12 }, (_, i) => getBeitrag(fahrer, i)).filter((b): b is NonNullable<typeof b> => !!b).reduce((sum, b) => sum + Number(b.betrag), 0)
          const start = FAHRER_START[fahrer]
          return (
            <div key={fahrer} className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <span className="inline-flex items-center gap-2 text-sm font-medium">
                    <span className={cn('h-2.5 w-2.5 rounded-full', FAHRER_FARBEN[fahrer])} />
                    {FAHRER_LABELS[fahrer]}
                  </span>
                  {start && isBeforeStart(fahrer, jahr, 0) && (
                    <p className="text-xs text-muted-foreground">
                      Dabei seit {formatMonat(new Date(start.year, start.month, 1))}
                    </p>
                  )}
                </div>
                <span className="text-sm font-semibold tabular-nums">{formatCurrency(total)}</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 12 }, (_, monatIdx) => {
                  const notYetMember = isBeforeStart(fahrer, jahr, monatIdx)
                  const paid = !!getBeitrag(fahrer, monatIdx)
                  const isDue = isBeitragFaellig(fahrer, jahr, monatIdx, now)
                  const isFuture = !isDue && !paid
                  return (
                    <button
                      key={monatIdx}
                      disabled={mutating || notYetMember}
                      onClick={() => !notYetMember && handleToggle(fahrer, monatIdx)}
                      className={cn(
                        'flex flex-col items-center justify-center rounded-lg py-1.5 transition-all min-h-[44px]',
                        notYetMember
                          ? 'bg-muted/50 text-muted-foreground/40 cursor-not-allowed'
                          : paid
                            ? 'bg-success/20 text-success shadow-sm hover:bg-success/30'
                            : isDue
                              ? 'bg-destructive/10 text-destructive ring-1 ring-inset ring-destructive/20 hover:bg-destructive/20'
                              : 'bg-muted text-muted-foreground hover:bg-muted/80',
                        !notYetMember && isFuture && 'opacity-50'
                      )}
                      aria-label={`${FAHRER_LABELS[fahrer]} ${MONATE[monatIdx]}: ${notYetMember ? 'Noch nicht Mitglied' : paid ? 'Bezahlt' : isDue ? 'Ausstehend' : 'Zukünftig'}`}
                    >
                      <span className="text-[10px] font-medium leading-none mb-0.5">{MONATE[monatIdx]}</span>
                      {notYetMember ? <span className="text-[9px]">—</span> : paid ? <Check className="h-3.5 w-3.5" /> : <X className="h-3 w-3" />}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {/* Summary */}
      <div className="flex flex-wrap justify-end gap-x-1 text-sm text-muted-foreground" aria-label="Beitragsübersicht">
        <span>Monatsbeiträge <span className="font-semibold text-foreground tabular-nums">{formatCurrency(monatTotal)}</span></span>
        {sonderTotal !== 0 && (
          <span>· Sonderzahlungen <span className="font-semibold text-foreground tabular-nums">{formatCurrency(sonderTotal)}</span></span>
        )}
        <span>· Total Beiträge <span className="font-semibold text-foreground tabular-nums">
            {formatCurrency(monatTotal + sonderTotal)}
          </span>
        </span>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Beitrag entfernen?"
        description={`Beitrag für ${deleteTarget?.label ?? ''} als nicht bezahlt markieren?`}
        confirmLabel="Entfernen"
        onConfirm={() => {
          if (deleteTarget) {
            deleteBeitrag.mutate(deleteTarget.id, {
              onSuccess: () => {
                toast.success('Beitrag entfernt')
                setDeleteTarget(null)
              },
            })
          }
        }}
        onCancel={() => setDeleteTarget(null)}
        isPending={deleteBeitrag.isPending}
      />
    </div>
  )
}
