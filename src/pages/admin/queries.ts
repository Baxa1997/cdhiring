import { useQuery } from '@tanstack/react-query'
import { listCompanies } from '@/api/admin'

export const useCompanies = (enabled = true) => useQuery({ queryKey: ['companies'], queryFn: listCompanies, enabled })
/** Carriers that wait for approval. Zero for everybody but administrators. */
export const useWaiting = (admin: boolean) => useCompanies(admin).data?.filter((c) => c.state === 'waiting').length ?? 0
