import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Eigentuemer } from '@/types'
import { isValidAnteile } from '@/lib/eigentuemer'

export function useEigentuemer() {
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['eigentuemer'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('eigentuemer')
        .select('*')
        .order('fahrer')
      if (error) throw new Error(error.message)
      return data as Eigentuemer[]
    },
  })

  const updateEigentuemer = useMutation({
    meta: { action: 'updateEigentuemer' },
    mutationFn: async (owners: Pick<Eigentuemer, 'id' | 'anteil_prozent' | 'einstieg_datum'>[]) => {
      if (!isValidAnteile(owners.map(owner => owner.anteil_prozent))) {
        throw new Error('Die Anteile müssen zusammen 100 % ergeben.')
      }
      // Members may only UPDATE these columns (migrations 033/034 grant no INSERT on eigentuemer), so an
      // upsert (INSERT ... ON CONFLICT) is refused. The whole set passed the 100 % rule above before any
      // row is written; then every row is updated together.
      const results = await Promise.all(owners.map(({ id, anteil_prozent, einstieg_datum }) =>
        supabase.from('eigentuemer').update({ anteil_prozent, einstieg_datum }).eq('id', id)))
      const failed = results.find(result => result.error)
      if (failed?.error) throw new Error(failed.error.message)
    },
    // Settled, not only success: after a partly failed save the page re-reads what is really stored.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['eigentuemer'] })
    },
  })

  return { eigentuemer: data ?? [], isLoading, updateEigentuemer }
}
