import { useQuery } from '@tanstack/react-query'
import { getDriver, listCalls, listCarriers, listDrivers, listPlacements, listSubmissions } from '@/api/recruiter'

export const useDrivers = () => useQuery({ queryKey: ['drivers'], queryFn: listDrivers })
export const useDriver = (id: string) => useQuery({ queryKey: ['driver', id], queryFn: () => getDriver(id) })
export const useCalls = (driverId: string) => useQuery({ queryKey: ['calls', driverId], queryFn: () => listCalls(driverId) })
export const useSubmissions = () => useQuery({ queryKey: ['submissions'], queryFn: listSubmissions })
export const usePlacements = () => useQuery({ queryKey: ['placements'], queryFn: listPlacements })
export const useCarriers = () => useQuery({ queryKey: ['carriers'], queryFn: listCarriers })
