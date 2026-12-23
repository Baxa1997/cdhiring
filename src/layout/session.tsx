import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { getMe, logout, resetDemoData, switchWorkspace } from '@/api/auth'
import { useAction } from '@/api/hooks'

export const useSession = () => useQuery({ queryKey: ['me'], queryFn: getMe, staleTime: Infinity })

/** For components inside the signed-in area. */
export function useMe() {
  const me = useSession().data
  if (!me) throw new Error('useMe needs a signed-in user')
  return me
}

/** Session changes drop all cached data, so nothing leaks from one workspace to another. */
export function useSessionActions() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const restart = (path: string) => async () => {
    await navigate(path)
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
  }
  return {
    switchTo: useAction(switchWorkspace, restart('/')),
    signOut: useAction(logout, restart('/login')),
    reset: useAction(resetDemoData, restart('/login')),
  }
}
