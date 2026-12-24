import type { AnonymousDriver, Application, CheckKey, DriverType, Evaluation, Lease, Offer, Question } from '@/domain/types'
import { callWorkspace } from './client'

export const listOffers = () => callWorkspace<Offer[]>('list_offers')
export const createOffer = ({ title, type }: { title: string; type: DriverType }) => callWorkspace<string>('create_offer', { p_title: title, p_type: type })
export const saveOffer = (offer: Offer) => callWorkspace<void>('save_offer', { p_offer: offer })

export interface MatchQuestion extends Question {
  /** Answered, and not opened since. */
  fresh: boolean
}
export interface Match {
  /** Contact fields are blank: the database does not send them. */
  driver: AnonymousDriver
  evaluation: Evaluation
  requested: boolean
  /** This company's questions about the driver, the newest first. */
  questions: MatchQuestion[]
}
export interface MatchResult {
  matches: Match[]
  screened: number
  /** First unmet requirement per hidden driver, as counts only. */
  blocked: { key: CheckKey | 'preferences'; count: number }[]
}
export const getMatches = (offerId: string) => callWorkspace<MatchResult>('get_matches', { p_offer: offerId })

export interface CarrierSummary {
  offers: { offer: Offer; total: number; fresh: number; answers: number }[]
  newMatches: number
  newAnswers: number
  requested: number
  inPipeline: number
  hired: number
  openPositions: number
  partnerRequests: number
}
export const getCarrierSummary = () => callWorkspace<CarrierSummary>('carrier_summary')

export const answerMatch = ({ driverId, offerId, state }: { driverId: string; offerId: string; state: 'interested' | 'passed' }) =>
  callWorkspace<void>('answer_match', { p_offer: offerId, p_driver: driverId, p_state: state })
export const logProfileView = ({ driverId, offerId }: { driverId: string; offerId: string }) => callWorkspace<void>('log_profile_view', { p_offer: offerId, p_driver: driverId })

/** The recruiter answers. Only one question per driver can wait for an answer. */
export const askQuestion = ({ driverId, offerId, question }: { driverId: string; offerId: string; question: string }) =>
  callWorkspace<void>('ask_question', { p_offer: offerId, p_driver: driverId, p_question: question })
export const readAnswers = (driverId: string) => callWorkspace<void>('read_answers', { p_driver: driverId })

/** Null removes the lease offer. */
export const saveLease = (lease: Lease | null) => callWorkspace<void>('save_lease', { p_lease: lease })

export interface PipelineItem {
  application: Application
  driver: { id: string; coDriverId: string | null; type: DriverType }
  offerTitle: string
  recruiterName: string
  /** Null once the access period is over, unless the driver was hired. The recruiter can extend it. */
  contacts: { name: string; phone: string; email: string }[] | null
}
export const listPipeline = () => callWorkspace<PipelineItem[]>('list_pipeline')
export const movePipeline = ({ driverId, stage }: { driverId: string; stage: number }) => callWorkspace<void>('move_application', { p_driver: driverId, p_stage: stage })
export const declineDriver = ({ driverId, reason }: { driverId: string; reason: string }) => callWorkspace<void>('decline_driver', { p_driver: driverId, p_reason: reason })

export interface Partner { recruiterId: string; name: string; state: 'pending' | 'active' }
export const listPartners = () => callWorkspace<Partner[]>('list_partners')
export const answerPartner = ({ recruiterId, accept }: { recruiterId: string; accept: boolean }) => callWorkspace<void>('answer_partner', { p_recruiter: recruiterId, p_accept: accept })

export const listLog = () => callWorkspace<{ at: string; text: string }[]>('list_log')
