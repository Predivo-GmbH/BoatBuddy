import { formatDate } from '@/lib/format'
import type { ChangelogEntry } from '@/types'

const SOURCE_CONFIRMATIONS: Record<string, { description: string; confirmLabel: string }> = {
  nutzungslog: {
    description: 'Damit wird auch die zugehörige Fahrt aus dem Nutzungslog gelöscht.',
    confirmLabel: 'Eintrag und Fahrt löschen',
  },
  ausgabe: {
    description: 'Damit wird auch die zugehörige Ausgabe gelöscht.',
    confirmLabel: 'Eintrag und Ausgabe löschen',
  },
  reservierung: {
    description: 'Damit wird auch die zugehörige Reservierung gelöscht.',
    confirmLabel: 'Eintrag und Reservierung löschen',
  },
  erstattung: {
    description: 'Damit wird die Rückerstattung der Ausgabe rückgängig gemacht (wieder als offen markiert).',
    confirmLabel: 'Eintrag löschen und Rückerstattung zurücknehmen',
  },
}

export function getChangelogDeleteConfirmation(entry: ChangelogEntry | undefined) {
  const confirmation = entry?.quelle_id && entry.quelle_typ && Object.hasOwn(SOURCE_CONFIRMATIONS, entry.quelle_typ)
    ? SOURCE_CONFIRMATIONS[entry.quelle_typ]
    : undefined

  if (!entry || !confirmation) {
    return { description: 'Soll dieser Eintrag wirklich gelöscht werden?', confirmLabel: 'Löschen' }
  }

  // The existing title includes amounts for expense/reimbursement entries. Keep it
  // verbatim instead of parsing editable prose or fetching the source record.
  return {
    ...confirmation,
    description: `${confirmation.description} Eintrag vom ${formatDate(entry.datum)}: „${entry.titel}“.`,
  }
}
