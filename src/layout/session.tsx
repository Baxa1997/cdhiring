import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { getMe, logout, switchWorkspace, type Me } from '@/api/auth'
import type { Workspace } from '@/domain/types'
import { clearNoteDrafts } from '@/lib/drafts'

export const useSession = () => useQuery({ queryKey: ['me'], queryFn: getMe, staleTime: Infinity, refetchInterval: false })

/** For components inside the signed-in area. */
export function useMe(): Me & { workspace: Workspace } {
  const me = useSession().data
  if (!me?.workspace) throw new Error('useMe needs a signed-in user with a workspace')
  return { ...me, workspace: me.workspace }
}

/**
 * Session changes drop all cached data in the same step that shows the new session,
 * so nothing carries over from one workspace to another.
 */
export function useSessionActions() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const change = <In,>(action: (input: In) => Promise<void>, path: string) => ({
    mutationFn: async (input: In) => {
      await action(input)
      return getMe()
    },
    onSuccess: async (me: Me | null) => {
      await navigate(path)
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
      client.setQueryData(['me'], me)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return {
    switchTo: useMutation(change(switchWorkspace, '/')),
    signOut: useMutation(change(async () => { await logout(); clearNoteDrafts() }, '/login')),
  }
}
