import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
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

/** All data belongs to the current workspace, so it goes in the same step that shows another one. */
function show(client: QueryClient, me: Me | null) {
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
  client.setQueryData(['me'], me)
}

/** An administrator can block a carrier or remove a person while they use the app. */
export async function recheckAccess(client: QueryClient) {
  const before = client.getQueryData<Me | null>(['me'])
  const me = await getMe().catch(() => before)
  const key = (m?: Me | null) => JSON.stringify(m?.workspace && [m.workspace.id, m.workspace.kind === 'carrier' && m.workspace.verified])
  if (me !== undefined && key(me) !== key(before)) show(client, me)
}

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
      show(client, me)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return {
    switchTo: useMutation(change(switchWorkspace, '/')),
    signOut: useMutation(change(async () => { await logout(); clearNoteDrafts() }, '/login')),
  }
}
