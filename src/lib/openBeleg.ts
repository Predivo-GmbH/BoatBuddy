import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'

/** Call directly from the click handler so the browser allows the new tab. */
export async function openBeleg(path: string): Promise<void> {
  let tab: Window | null = null
  try {
    tab = window.open('', '_blank')
    if (!tab) throw new Error('Tab could not be opened')
    tab.opener = null
    const { data, error } = await supabase.storage.from('dokumente').createSignedUrl(path, 600)
    if (error || !data?.signedUrl) throw new Error('Receipt URL could not be created')
    tab.location.href = data.signedUrl
  } catch {
    tab?.close()
    toast.error('Beleg konnte nicht geöffnet werden')
  }
}
