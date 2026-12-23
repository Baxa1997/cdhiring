import { useQuery } from '@tanstack/react-query'
import { getCarrierSummary, getMatches, listLog, listOffers, listPartners, listPipeline } from '@/api/carrier'

export const useSummary = () => useQuery({ queryKey: ['carrier-summary'], queryFn: getCarrierSummary })
export const useOffers = () => useQuery({ queryKey: ['offers'], queryFn: listOffers })
export const useMatches = (offerId: string) => useQuery({ queryKey: ['matches', offerId], queryFn: () => getMatches(offerId) })
export const usePipeline = () => useQuery({ queryKey: ['pipeline'], queryFn: listPipeline })
export const usePartners = () => useQuery({ queryKey: ['partners'], queryFn: listPartners })
export const useLog = () => useQuery({ queryKey: ['log'], queryFn: listLog })
