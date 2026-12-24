import type { AnonymousDriver, Application, CarrierWorkspace, Driver, DriverType, Evaluation, MissedStatus, Offer, Question } from '@/domain/types'
import { isoDay } from '@/lib/date'
import type { LeadRow } from '@/lib/import'
import { callWorkspace } from './client'

/** How long a carrier keeps the contact details. The database uses app.contact_end(). */
export const CONTACT_DAYS = 14

export interface DriverListItem extends Driver {
  /** Carriers waiting for an answer about this driver. */
  interested: number
  /** Questions from carriers without an answer. */
  questions: number
}
export const listDrivers = () => callWorkspace<DriverListItem[]>('list_drivers')

export interface CarrierOption {
  carrier: CarrierWorkspace
  offer: Offer
  evaluation: Evaluation
  canApply: boolean
  /** Another recruiter was first to submit this person to the carrier. */
  taken: boolean
}
export interface DriverQuestion extends Question {
  carrierId: string
  carrierName: string
  offerTitle: string
}
/** A submission that is over. */
export interface PastSubmission {
  id: string
  carrierName: string
  offerTitle: string
  appliedOn: string
  endedOn: string
  outcome: 'declined' | 'withdrawn' | 'left'
  reason: string
}
export interface DriverDetail {
  driver: Driver
  /** What carriers see. Null while the profile is incomplete. */
  publicProfile: AnonymousDriver | null
  /** Carriers this open-to-work profile currently reaches. */
  alerted: string[]
  /** Unanswered ones first. */
  questions: DriverQuestion[]
  interested: CarrierOption[]
  /** Asked for the driver, but the recruiter said no or withdrew. Can still be applied to. */
  rejected: CarrierOption[]
  dedicated: CarrierOption[]
  application: SubmissionItem | null
  past: PastSubmission[]
}
export const getDriver = (id: string) => callWorkspace<DriverDetail>('get_driver', { p_driver: id })

export const importDrivers = (rows: LeadRow[]) => callWorkspace<{ added: number; skipped: number; lastId: string | null }>('import_drivers', { p_rows: rows })
export async function createDriver(input: { name: string; phone: string }) {
  const { lastId } = await importDrivers([{ ...input, email: '', home: '', extra: {} }])
  if (!lastId) throw new Error('Enter a phone number that is not in your database yet.')
  return lastId
}

export type DriverPatch = Pick<Driver, 'people' | 'profile' | 'consent' | 'type'>
export const updateDriver = ({ id, patch }: { id: string; patch: DriverPatch }) => callWorkspace<void>('update_driver', { p_driver: id, p_patch: patch })
export const deleteDriver = (id: string) => callWorkspace<void>('delete_driver', { p_driver: id })

/** Resolves to the number of carriers that can see the profile now. */
export const openToWork = (id: string) => callWorkspace<number>('open_to_work', { p_driver: id })
export const recordMissedCall = ({ id, status, note = '' }: { id: string; status: MissedStatus; note?: string }) =>
  callWorkspace<void>('record_missed_call', { p_driver: id, p_status: status, p_today: isoDay(), p_note: note })

/** A missed call, a note about a call that worked out, or both. Never shown to carriers. */
export interface CallEntry {
  id: number
  at: string
  outcome: MissedStatus | null
  note: string
  /** Null when the account no longer exists. */
  author: string | null
  /** Written by the signed-in user, who may change the note. */
  mine: boolean
}
export const listCalls = (driverId: string) => callWorkspace<CallEntry[]>('list_calls', { p_driver: driverId })
export const addNote = ({ driverId, note }: { driverId: string; note: string }) => callWorkspace<void>('add_note', { p_driver: driverId, p_note: note })
/** An empty note removes the entry. A missed call stays in the history. */
export const editNote = ({ id, note }: { id: number; note: string }) => callWorkspace<void>('edit_note', { p_call: id, p_note: note })

/** Can be sent again to correct it. */
export const answerQuestion = ({ id, answer }: { id: string; answer: string }) => callWorkspace<void>('answer_question', { p_question: id, p_answer: answer })

/** Submits the driver to one carrier and unlocks contact details for that carrier only. */
export const applyToOffer = ({ driverId, offerId }: { driverId: string; offerId: string }) => callWorkspace<void>('apply_to_offer', { p_driver: driverId, p_offer: offerId })
export const rejectInterest = ({ driverId, carrierId }: { driverId: string; carrierId: string }) => callWorkspace<void>('reject_interest', { p_driver: driverId, p_carrier: carrierId })
/** Gives the carrier the contact details for another CONTACT_DAYS from today. */
export const extendContact = (driverId: string) => callWorkspace<void>('extend_contact', { p_driver: driverId })
/** After a carrier's decline, or when the driver withdraws. */
export const endSubmission = (driverId: string) => callWorkspace<void>('end_submission', { p_driver: driverId })

export interface SubmissionItem {
  application: Application
  driver: { id: string; type: DriverType; name: string; phone: string }
  carrierName: string
  offerTitle: string
}
export const listSubmissions = () => callWorkspace<SubmissionItem[]>('list_submissions')
export const moveSubmission = ({ driverId, stage }: { driverId: string; stage: number }) => callWorkspace<void>('move_application', { p_driver: driverId, p_stage: stage })

/** A hire. Stays when the driver's profile is deleted. */
export interface Placement {
  id: string
  driverId: string
  driverName: string
  type: DriverType
  carrierName: string
  offerTitle: string
  hiredOn: string
  leftOn: string | null
  hasProfile: boolean
}
export const listPlacements = () => callWorkspace<Placement[]>('list_placements')
/** The driver left the job and becomes a new lead again. */
export const endPlacement = ({ driverId, leftOn }: { driverId: string; leftOn: string }) => callWorkspace<void>('end_placement', { p_driver: driverId, p_left_on: leftOn })

export interface DirectoryItem {
  carrier: CarrierWorkspace
  offers: Offer[]
  partnership: 'pending' | 'active' | null
}
export const listCarriers = () => callWorkspace<DirectoryItem[]>('list_carriers')
export const requestPartnership = (carrierId: string) => callWorkspace<void>('request_partnership', { p_carrier: carrierId })
