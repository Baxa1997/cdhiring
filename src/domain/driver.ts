import {
  CDL_CLASSES, DRIVER_TYPES, ENDORSEMENTS, LOADS, PAY_UNITS, ROUTES, SAP_STATUSES, YES_NO,
  type Driver, type DriverType, type Person, type Profile,
} from './types'

export const typeInfo = (type: DriverType) => DRIVER_TYPES.find((t) => t.id === type)!

export const COMPANY_STAGES = ['Record checking', 'Approved', 'Drug test booking', 'Flight ticket booking', 'Orientation', 'Hired']
export const OWNER_STAGES = ['Record checking', 'Drug test booking', 'Sending company package', 'Hired']
export const stagesFor = (type: DriverType) => (typeInfo(type).owner ? OWNER_STAGES : COMPANY_STAGES)

export const emptyPerson = (): Person => ({
  name: '', phone: '', email: '', expYears: null, expMonths: null, home: '', cdlState: '', mvr: '', sap: '', psp: '', age: null,
})
export const emptyProfile = (): Profile => ({
  loads: [], cls: '', truckYear: null, plate: '', miles: null, otr: null, timeOff: '', endorsements: [],
  pay: null, payUnit: '', tax: '', laneNotes: '', routes: [], readyDate: '',
})

type Kind = 'text' | 'tel' | 'email' | 'number' | 'state' | 'date' | 'experience' | 'choice' | 'checks'
interface FieldBase {
  label: string
  kind: Kind
  options?: readonly string[]
  placeholder?: string
  wide?: boolean
  /** Never shown to carriers before the driver agrees. */
  contact?: boolean
  /** Free text: contact details typed here must be hidden from carriers. */
  freeText?: boolean
}
export interface PersonField extends FieldBase { key: keyof Person }
export interface ProfileField extends FieldBase { key: keyof Profile; ownerOnly?: boolean }

/** Single source for the call form, the completeness check and the carrier-facing profile. */
export const PERSON_FIELDS: PersonField[] = [
  { key: 'name', label: 'Driver name', kind: 'text', contact: true },
  { key: 'phone', label: 'Phone number', kind: 'tel', contact: true },
  { key: 'email', label: 'Email address', kind: 'email', contact: true },
  { key: 'expYears', label: 'Experience', kind: 'experience' },
  { key: 'home', label: 'Home state', kind: 'state', placeholder: 'e.g. TX' },
  { key: 'cdlState', label: 'CDL state', kind: 'state', placeholder: 'e.g. TX' },
  { key: 'age', label: 'Age', kind: 'number' },
  { key: 'mvr', label: 'MVR', kind: 'choice', options: YES_NO },
  { key: 'psp', label: 'PSP', kind: 'choice', options: YES_NO },
  { key: 'sap', label: 'SAP', kind: 'choice', options: SAP_STATUSES },
]
export const PROFILE_FIELDS: ProfileField[] = [
  { key: 'loads', label: 'Loads can do', kind: 'checks', options: LOADS, wide: true },
  { key: 'cls', label: 'CDL class', kind: 'choice', options: CDL_CLASSES },
  { key: 'routes', label: 'Routes', kind: 'checks', options: ROUTES },
  { key: 'endorsements', label: 'Endorsements', kind: 'checks', options: [...ENDORSEMENTS, 'None'], wide: true },
  { key: 'truckYear', label: 'Truck year', kind: 'number', placeholder: 'e.g. 2021', ownerOnly: true },
  { key: 'plate', label: 'Own plate', kind: 'choice', options: YES_NO, ownerOnly: true },
  { key: 'miles', label: 'Weekly miles', kind: 'number', placeholder: 'e.g. 2600' },
  { key: 'otr', label: 'OTR weeks', kind: 'number', placeholder: 'Weeks out' },
  { key: 'timeOff', label: 'Time off', kind: 'text', placeholder: 'e.g. 4 days after 3 weeks', freeText: true },
  { key: 'readyDate', label: 'Ready date', kind: 'date' },
  { key: 'pay', label: 'Desired pay', kind: 'number', placeholder: 'e.g. 0.62, 1600 or 85' },
  { key: 'payUnit', label: 'Pay unit', kind: 'choice', options: PAY_UNITS },
  { key: 'tax', label: 'Tax form', kind: 'choice', options: ['W2', '1099'] },
  { key: 'laneNotes', label: 'Notes for lanes', kind: 'text', placeholder: 'Preferred lanes', wide: true, ownerOnly: true, freeText: true },
]
export const profileFieldsFor = (type: DriverType) => PROFILE_FIELDS.filter((f) => !f.ownerOnly || typeInfo(type).owner)

const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === 'string' ? !v.trim() : Array.isArray(v) && !v.length)

export function progress(d: Pick<Driver, 'type' | 'people' | 'profile'>): { missing: string[]; total: number } {
  if (!d.type) return { missing: ['Driver type'], total: 1 }
  const team = typeInfo(d.type).team
  const people = team ? [0, 1] : [0]
  const missing: string[] = []
  for (const n of people)
    for (const f of PERSON_FIELDS)
      if (isEmpty(d.people[n]?.[f.key])) missing.push(team ? `${f.label} #${n + 1}` : f.label)
  const shared = profileFieldsFor(d.type)
  for (const f of shared) if (isEmpty(d.profile[f.key])) missing.push(f.label)
  return { missing, total: people.length * PERSON_FIELDS.length + shared.length }
}

export const months = (p: Person) => (p.expYears ?? 0) * 12 + (p.expMonths ?? 0)
export const formatMonths = (m: number) => `${Math.floor(m / 12)} yr ${m % 12} mo`
export function formatPay(pay: number | null, unit: string) {
  if (pay === null) return '—'
  if (unit === '% of gross') return `${pay}% of gross`
  if (unit === '$ per week') return `$${pay.toLocaleString('en-US')} per week`
  return `$${pay.toFixed(2)} per mile`
}
export const driverIds = (d: Driver) => (d.coDriverId ? `${d.id} + ${d.coDriverId}` : d.id)
export const digits = (s: string) => s.replace(/\D/g, '')

/** Hides emails, phone numbers and the drivers' own names in free text. */
export function scrub(text: string, people: Person[]) {
  let out = text.replace(/\S+@\S+/g, '[hidden]').replace(/\+?\(?\d[\d\s().-]{6,}\d/g, '[hidden]')
  const names = people.flatMap((p) => p.name.split(/[^\p{L}\p{N}]+/u)).filter((n) => n.length > 2)
  for (const n of names) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${n}(?![\\p{L}\\p{N}])`, 'giu'), '[hidden]')
  return out
}

export interface PublicRow { label: string; value: string }

/** The only view of a driver a carrier gets before the driver agrees to share contact details. */
export function publicRows(d: Driver): PublicRow[] {
  if (!d.type) return []
  const people = d.people.slice(0, typeInfo(d.type).team ? 2 : 1)
  const rows: PublicRow[] = [{ label: 'Driver ID', value: driverIds(d) }, { label: 'Driver type', value: typeInfo(d.type).label }]
  for (const f of PERSON_FIELDS) {
    if (f.contact) continue
    rows.push({ label: f.label, value: people.map((p) => (f.kind === 'experience' ? formatMonths(months(p)) : String(p[f.key] ?? '—'))).join(' / ') })
  }
  for (const f of profileFieldsFor(d.type)) {
    if (f.key === 'payUnit') continue
    const v = d.profile[f.key]
    let value = Array.isArray(v) ? v.join(', ') : String(v ?? '—')
    if (f.key === 'pay') value = formatPay(d.profile.pay, d.profile.payUnit)
    if (f.freeText) value = scrub(value, people)
    rows.push({ label: f.label, value })
  }
  return rows
}

export type FollowUp = 'none' | 'tomorrow' | 'due' | 'exhausted'
/** One follow-up on a later day after the first missed call. After a second miss only deleting is left. */
export function followUp(d: Pick<Driver, 'status' | 'missedCalls' | 'lastMissedOn'>, today: string): FollowUp {
  if (!['voicemail', 'not_interested', 'no_answer'].includes(d.status)) return 'none'
  if (d.missedCalls >= 2) return 'exhausted'
  return d.lastMissedOn && today > d.lastMissedOn ? 'due' : 'tomorrow'
}
