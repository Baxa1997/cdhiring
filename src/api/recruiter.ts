import { digits, emptyPerson, emptyProfile, progress, typeInfo } from '@/domain/driver'
import { DIRECT_APPLY_SCORE, evaluate, isHiring, isMatch, suitsDedicated, type Evaluation } from '@/domain/matching'
import type { Application, CarrierWorkspace, Driver, DriverType, Interest, MissedStatus, Offer, Partnership } from '@/domain/types'
import { isoDay } from '@/lib/date'
import type { LeadRow } from '@/lib/import'
import { ApiError, readDb, request, writeDb } from '@/mocks/db'
import type { Db } from '@/mocks/seed'
import { requireRecruiter } from './auth'
import { moveApplication } from './pipeline'

export const CONTACT_DAYS = 14

function own(db: Db, id: string): Driver {
  const me = requireRecruiter()
  const d = db.drivers.find((x) => x.id === id && x.recruiterId === me.id)
  if (!d) throw new ApiError('Driver not found.')
  return d
}
const carrierOf = (db: Db, id: string) => db.workspaces.find((w) => w.id === id) as CarrierWorkspace
const clearLinks = (db: Db, driverId: string) => {
  db.interests = db.interests.filter((i) => i.driverId !== driverId)
  db.applications = db.applications.filter((a) => a.driverId !== driverId)
}

export interface DriverListItem extends Driver {
  /** Carriers waiting for an answer about this driver. */
  interested: number
}
const liveInterests = (db: Db, d: Driver) => (d.status === 'open' ? db.interests.filter((i) => i.driverId === d.id && i.state === 'interested') : [])

export const listDrivers = () =>
  request(() => {
    const me = requireRecruiter()
    const db = readDb()
    return db.drivers.filter((d) => d.recruiterId === me.id).map((d): DriverListItem => ({ ...d, interested: liveInterests(db, d).length }))
  })

export interface CarrierOption {
  carrier: CarrierWorkspace
  offer: Offer
  evaluation: Evaluation
  canApply: boolean
}
export interface DriverDetail {
  driver: Driver
  /** Carriers whose offer this open-to-work profile currently reaches. */
  alerted: string[]
  interested: CarrierOption[]
  dedicated: CarrierOption[]
  application: SubmissionItem | null
}
export const getDriver = (id: string) =>
  request((): DriverDetail => {
    const db = readDb()
    const d = own(db, id)
    const option = (offer: Offer): CarrierOption => {
      const evaluation = evaluate(d, offer)
      return { carrier: carrierOf(db, offer.carrierId), offer, evaluation, canApply: isHiring(offer) }
    }
    const byScore = (a: CarrierOption, b: CarrierOption) => b.evaluation.score - a.evaluation.score
    const partners = db.partnerships.filter((p) => p.recruiterId === d.recruiterId && p.state === 'active').map((p) => p.carrierId)
    const complete = !progress(d).missing.length
    const app = db.applications.find((a) => a.driverId === d.id)
    return {
      driver: d,
      alerted: [...new Set(db.offers.filter((o) => carrierOf(db, o.carrierId).verified && isMatch(d, o)).map((o) => carrierOf(db, o.carrierId).name))],
      interested: liveInterests(db, d).flatMap((i) => db.offers.filter((o) => o.id === i.offerId)).map(option).sort(byScore),
      dedicated: complete
        ? db.offers.filter((o) => partners.includes(o.carrierId) && suitsDedicated(d, o)).map(option)
            .map((x) => ({ ...x, canApply: x.evaluation.score > DIRECT_APPLY_SCORE })).sort(byScore)
        : [],
      application: app ? submission(db, app, d) : null,
    }
  })

const blank = (db: Db, recruiterId: string): Driver => ({
  id: `DRV-${db.nextDriver++}`, coDriverId: null, recruiterId, type: null, people: [emptyPerson()], profile: emptyProfile(), extra: {},
  consent: false, status: 'new', missedCalls: 0, lastMissedOn: null, createdOn: isoDay(),
})

const phoneKey = (s: string) => digits(s).slice(-10)

export const createDriver = (input: { name: string; phone: string }) =>
  request(() =>
    writeDb((db) => {
      const d = blank(db, requireRecruiter().id)
      if (phoneKey(input.phone) && db.drivers.some((x) => x.recruiterId === d.recruiterId && x.people.some((p) => phoneKey(p.phone) === phoneKey(input.phone))))
        throw new ApiError('A driver with this phone number is already in your database.')
      Object.assign(d.people[0], input)
      db.drivers.unshift(d)
      return d.id
    }),
  )

export const importDrivers = (rows: LeadRow[]) =>
  request(() =>
    writeDb((db) => {
      const me = requireRecruiter()
      const seen = new Set(db.drivers.filter((d) => d.recruiterId === me.id).flatMap((d) => d.people.map((p) => phoneKey(p.phone))))
      const added: Driver[] = []
      for (const row of rows) {
        const key = phoneKey(row.phone)
        if (!row.name || !key || seen.has(key)) continue
        seen.add(key)
        const d = blank(db, me.id)
        d.people[0] = { ...d.people[0], name: row.name, phone: row.phone, email: row.email, home: row.home }
        d.extra = row.extra
        added.push(d)
      }
      db.drivers.unshift(...added)
      return { added: added.length, skipped: rows.length - added.length }
    }),
  )

export type DriverPatch = Pick<Driver, 'people' | 'profile' | 'consent' | 'type'>
export const updateDriver = ({ id, patch }: { id: string; patch: DriverPatch }) =>
  request(() =>
    writeDb((db) => {
      const d = own(db, id)
      if (patch.type !== d.type) {
        if (d.status === 'applied') throw new ApiError('The driver type cannot change while the driver is submitted to a carrier.')
        clearLinks(db, d.id)
        if (d.status === 'open') d.status = 'new'
        d.type = patch.type
        const team = !!d.type && typeInfo(d.type).team
        d.coDriverId = team ? (d.coDriverId ?? `DRV-${db.nextDriver++}`) : null
      }
      if (['open', 'applied'].includes(d.status) && progress({ ...d, ...patch }).missing.length)
        throw new ApiError('A shared profile has to stay complete.')
      if (d.status === 'applied' && !patch.consent) throw new ApiError('Withdraw the driver from the carrier first.')
      d.people = patch.people
      d.profile = patch.profile
      d.consent = patch.consent
      // Without consent nothing stays visible to carriers.
      if (!d.consent && d.status === 'open') {
        d.status = 'new'
        clearLinks(db, d.id)
      }
    }),
  )

export const deleteDriver = (id: string) =>
  request(() =>
    writeDb((db) => {
      const d = own(db, id)
      clearLinks(db, d.id)
      db.drivers = db.drivers.filter((x) => x !== d)
    }),
  )

const assertShareable = (d: Driver) => {
  if (progress(d).missing.length) throw new ApiError('Fill in every field first.')
  if (!d.consent) throw new ApiError('The driver has to agree to share an anonymous profile.')
}

export const openToWork = (id: string) =>
  request(() =>
    writeDb((db) => {
      const d = own(db, id)
      assertShareable(d)
      if (d.status === 'applied') throw new ApiError('This driver is already submitted to a carrier.')
      Object.assign(d, { status: 'open', missedCalls: 0, lastMissedOn: null })
      return new Set(db.offers.filter((o) => carrierOf(db, o.carrierId).verified && isMatch(d, o)).map((o) => o.carrierId)).size
    }),
  )

export const recordMissedCall = ({ id, status }: { id: string; status: MissedStatus }) =>
  request(() =>
    writeDb((db) => {
      const d = own(db, id)
      if (d.status === 'applied') throw new ApiError('This driver is already submitted to a carrier.')
      const today = isoDay()
      // Several attempts on one day count once.
      if (d.lastMissedOn !== today) d.missedCalls += 1
      Object.assign(d, { status, lastMissedOn: today })
      clearLinks(db, d.id)
    }),
  )

/** Submits the driver to one carrier and unlocks contact details for that carrier only. */
export const applyToOffer = ({ driverId, offerId }: { driverId: string; offerId: string }) =>
  request(() =>
    writeDb((db) => {
      const me = requireRecruiter()
      const d = own(db, driverId)
      const offer = db.offers.find((o) => o.id === offerId)
      assertShareable(d)
      if (d.status === 'applied') throw new ApiError('This driver is already submitted to a carrier.')
      if (!offer || !isHiring(offer)) throw new ApiError('This offer is no longer open.')
      const asked = liveInterests(db, d).some((i) => i.offerId === offerId)
      const partner = db.partnerships.some((p) => p.recruiterId === me.id && p.carrierId === offer.carrierId && p.state === 'active')
      const direct = partner && suitsDedicated(d, offer) && evaluate(d, offer).score > DIRECT_APPLY_SCORE
      if (!asked && !direct) throw new ApiError('This carrier did not ask for the driver and is not a dedicated carrier.')
      Object.assign(d, { status: 'applied', missedCalls: 0, lastMissedOn: null })
      db.applications.push({
        driverId, carrierId: offer.carrierId, offerId, stage: 0, updatedBy: me.name, declined: false,
        appliedOn: isoDay(), contactUntil: isoDay(CONTACT_DAYS), hiredOn: null,
      })
    }),
  )

export const rejectInterest = ({ driverId, carrierId }: { driverId: string; carrierId: string }) =>
  request(() =>
    writeDb((db) => {
      own(db, driverId)
      const i = db.interests.find((x) => x.driverId === driverId && x.carrierId === carrierId)
      if (i) i.state = 'rejected'
    }),
  )

/** Ends a submission: after a carrier's decline, or when the driver withdraws. The carrier loses access. */
export const endSubmission = (driverId: string) =>
  request(() =>
    writeDb((db) => {
      const d = own(db, driverId)
      const app = db.applications.find((a) => a.driverId === driverId)
      if (!app) throw new ApiError('This driver is not submitted to a carrier.')
      if (app.hiredOn) throw new ApiError('This driver is already hired.')
      db.applications = db.applications.filter((a) => a !== app)
      const ended: Interest = { driverId, carrierId: app.carrierId, offerId: app.offerId, state: 'rejected', on: isoDay() }
      db.interests = [...db.interests.filter((i) => !(i.driverId === driverId && i.carrierId === app.carrierId)), ended]
      d.status = 'open'
    }),
  )

export interface SubmissionItem {
  application: Application
  driver: { id: string; type: DriverType; name: string; phone: string }
  carrierName: string
  offerTitle: string
}
function submission(db: Db, application: Application, d: Driver): SubmissionItem {
  return {
    application,
    driver: { id: d.id, type: d.type!, name: d.people.map((p) => p.name).join(' & '), phone: d.people[0].phone },
    carrierName: carrierOf(db, application.carrierId).name,
    offerTitle: db.offers.find((o) => o.id === application.offerId)?.title ?? 'Removed offer',
  }
}
export const listSubmissions = () =>
  request(() => {
    const me = requireRecruiter()
    const db = readDb()
    return db.applications.flatMap((a) => {
      const d = db.drivers.find((x) => x.id === a.driverId && x.recruiterId === me.id)
      return d ? [submission(db, a, d)] : []
    })
  })

export const moveSubmission = ({ driverId, stage }: { driverId: string; stage: number }) =>
  request(() =>
    writeDb((db) => {
      own(db, driverId)
      moveApplication(db, driverId, stage, requireRecruiter().name)
    }),
  )

export interface DirectoryItem {
  carrier: CarrierWorkspace
  offers: Offer[]
  partnership: Partnership['state'] | null
}
export const listCarriers = () =>
  request(() => {
    const me = requireRecruiter()
    const db = readDb()
    return db.workspaces.filter((w) => w.kind === 'carrier').filter((w) => w.verified).map((carrier): DirectoryItem => ({
      carrier,
      offers: db.offers.filter((o) => o.carrierId === carrier.id && isHiring(o)),
      partnership: db.partnerships.find((p) => p.recruiterId === me.id && p.carrierId === carrier.id)?.state ?? null,
    }))
  })

export const requestPartnership = (carrierId: string) =>
  request(() =>
    writeDb((db) => {
      const me = requireRecruiter()
      if (!db.partnerships.some((p) => p.recruiterId === me.id && p.carrierId === carrierId))
        db.partnerships.push({ recruiterId: me.id, carrierId, state: 'pending' })
    }),
  )
