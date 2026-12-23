import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

/**
 * Runs a write, then refreshes every query: one action can change counts, lists
 * and matches at once. Failures show as a toast, unless the form shows them itself.
 */
export function useAction<In, Out>(fn: (input: In) => Promise<Out>, onDone?: (out: Out, input: In) => void, { quiet = false } = {}) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (out, input) => {
      onDone?.(out, input)
      await client.invalidateQueries()
    },
    onError: (e) => { if (!quiet) toast.error(e.message) },
  })
}
