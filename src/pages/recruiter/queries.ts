import { useQuery } from '@tanstack/react-query'
import { getDriver, listCarriers, listDrivers, listSubmissions } from '@/api/recruiter'

export const useDrivers = () => useQuery({ queryKey: ['drivers'], queryFn: listDrivers })
export const useDriver = (id: string) => useQuery({ queryKey: ['driver', id], queryFn: () => getDriver(id) })
export const useSubmissions = () => useQuery({ queryKey: ['submissions'], queryFn: listSubmissions })
export const useCarriers = () => useQuery({ queryKey: ['carriers'], queryFn: listCarriers })
