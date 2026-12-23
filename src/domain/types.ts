export const DRIVER_TYPES = [
  { id: 'company_solo', label: 'Company solo driver', short: 'Solo CD', team: false, owner: false },
  { id: 'company_team', label: 'Company team drivers', short: 'Team CD', team: true, owner: false },
  { id: 'owner_solo', label: 'Solo owner operator', short: 'Solo OO', team: false, owner: true },
  { id: 'owner_team', label: 'Team owner operators', short: 'Team OO', team: true, owner: true },
] as const
export type DriverType = (typeof DRIVER_TYPES)[number]['id']

export const LOADS = ['Amazon', 'Dry van', 'Reefer', 'Hazmat', 'Flatbed', 'Stepdeck', 'Conestoga'] as const
export const CDL_CLASSES = ['A', 'B', 'C'] as const
export const SAP_STATUSES = ['No', 'Step 6', 'Completed'] as const
export const ENDORSEMENTS = ['H Hazmat', 'N Tanker', 'T Doubles/Triples', 'X Hazmat + Tanker'] as const
export const PAY_UNITS = ['$ per mile', '$ per week', '% of gross'] as const
export const ROUTES = ['OTR', 'Local', 'Regional'] as const
export const YES_NO = ['Yes', 'No'] as const

export type PayUnit = (typeof PAY_UNITS)[number]

/** One human. A team profile has two of these. */
export interface Person {
  name: string
  phone: string
  email: string
  expYears: number | null
  expMonths: number | null
  home: string
  cdlState: string
  mvr: string
  sap: string
  psp: string
  age: number | null
}

/** What the recruiter collects on the call, shared by both drivers of a team. */
export interface Profile {
  loads: string[]
  cls: string
  truckYear: number | null
  plate: string
  miles: number | null
  otr: number | null
  timeOff: string
  endorsements: string[]
  pay: number | null
  payUnit: string
  tax: string
  laneNotes: string
  routes: string[]
  readyDate: string
}

export type MissedStatus = 'voicemail' | 'not_interested' | 'no_answer'
export type DriverStatus = 'new' | 'open' | 'applied' | MissedStatus

export const STATUS_LABEL: Record<DriverStatus, string> = {
  new: 'New lead',
  open: 'Open to work',
  applied: 'Submitted',
  voicemail: 'Voicemail left',
  not_interested: 'Not interested',
  no_answer: 'No answer',
}

export interface Driver {
  id: string
  /** ID of the second driver of a team. */
  coDriverId: string | null
  recruiterId: string
  type: DriverType | null
  people: Person[]
  profile: Profile
  /** Columns from an imported sheet that have no field of their own. */
  extra: Record<string, string>
  /** The driver agreed on the call to share an anonymous profile. */
  consent: boolean
  status: DriverStatus
  /** Unsuccessful call attempts, and the day of the last one. */
  missedCalls: number
  lastMissedOn: string | null
  createdOn: string
}

export type Level = 'must' | 'pref' | 'off'
export const LEVELS: { id: Level; label: string }[] = [
  { id: 'must', label: 'Must-have' },
  { id: 'pref', label: 'Preferred' },
  { id: 'off', label: 'Ignore' },
]

export const REQUIREMENT_KEYS = [
  'loads', 'exp', 'age', 'cdl', 'home', 'mvr', 'sap', 'psp', 'endorsements',
  'pay', 'miles', 'otr', 'ready', 'routes', 'truck', 'plate',
] as const
export type RequirementKey = (typeof REQUIREMENT_KEYS)[number]

export interface Offer {
  id: string
  carrierId: string
  title: string
  active: boolean
  openings: number
  type: DriverType
  classes: string[]
  loads: string[]
  minExpMonths: number
  minAge: number
  cdlStates: string[]
  homeStates: string[]
  mvr: string
  sap: string[]
  psp: string
  endorsements: string[]
  pay: number
  payUnit: PayUnit
  miles: number
  otr: number
  neededBy: string
  routes: string[]
  minTruckYear: number
  plate: string
  levels: Record<RequirementKey, Level>
}

export interface RecruiterWorkspace {
  kind: 'recruiter'
  id: string
  name: string
}

export interface CarrierWorkspace {
  kind: 'carrier'
  id: string
  name: string
  usdot: string
  mc: string
  verified: boolean
  base: string
  contact: { name: string; role: string; phone: string; email: string }
  telegram: string
  whatsapp: string
  lease: { weekly: number; term: string; note: string } | null
}
export type Workspace = RecruiterWorkspace | CarrierWorkspace

/** A carrier's answer to a matching anonymous profile. */
export interface Interest {
  driverId: string
  carrierId: string
  offerId: string
  state: 'interested' | 'passed' | 'rejected'
  on: string
}

/** A driver put forward to one carrier, with contact details unlocked. */
export interface Application {
  driverId: string
  carrierId: string
  offerId: string
  stage: number
  updatedBy: string
  declined: boolean
  appliedOn: string
  contactUntil: string
  hiredOn: string | null
}

export interface Partnership {
  recruiterId: string
  carrierId: string
  state: 'pending' | 'active'
}

export interface LogEntry {
  carrierId: string
  at: string
  text: string
}

export interface User {
  id: string
  name: string
  email: string
  workspaceIds: string[]
}
