import { driverIds, publicRows, typeInfo, type PublicRow } from '@/domain/driver'
import { evaluate, isHiring, isMatch, matchLine, type Evaluation } from '@/domain/matching'
import type { Application, Driver, DriverType, Offer } from '@/domain/types'
import { isoDay } from '@/lib/date'
import { ApiError, readDb, request, writeDb } from '@/mocks/db'
import { newOffer, type Db } from '@/mocks/seed'
import { requireCarrier } from './auth'
import { moveApplication } from './pipeline'

const record = (db: Db, carrierId: string, text: string) => db.log.unshift({ carrierId, at: new Date().toISOString(), text })

export const listOffers = () =>
  request(() => {
    const me = requireCarrier()
    return readDb().offers.filter((o) => o.carrierId === me.id)
  })

export const createOffer = (input: { title: string; type: DriverType }) =>
  request(() =>
    writeDb((db) => {
      const offer = newOffer(`of-${db.nextId++}`, requireCarrier().id, input.title, input.type)
      db.offers.push(offer)
      return offer.id
    }),
  )

export const saveOffer = (offer: Offer) =>
  request(() =>
    writeDb((db) => {
      const me = requireCarrier()
      const i = db.offers.findIndex((o) => o.id === offer.id && o.carrierId === me.id)
      if (i < 0) throw new ApiError('Offer not found.')
      if (!offer.title.trim()) throw new ApiError('Give the offer a title.')
      if (!offer.classes.length) throw new ApiError('Choose at least one CDL class.')
      db.offers[i] = { ...offer, carrierId: me.id }
    }),
  )

/** An anonymous match. It never carries a name, phone number or email. */
export interface Match {
  driverId: string
  displayId: string
  typeLabel: string
  line: string
  evaluation: Evaluation
  rows: PublicRow[]
  requested: boolean
}
export interface MatchResult {
  matches: Match[]
  screened: number
  /** First unmet requirement per hidden driver, as counts only. */
  blocked: { reason: string; count: number }[]
}

function matchesFor(db: Db, carrierId: string, offer: Offer): MatchResult {
  const interest = (d: Driver) => db.interests.find((i) => i.driverId === d.id && i.carrierId === carrierId)
  const pool = db.drivers.filter((d) => d.status === 'open' && d.consent && !['passed', 'rejected'].includes(interest(d)?.state ?? ''))
  const matches: Match[] = []
  const blocked = new Map<string, number>()
  for (const d of pool) {
    const evaluation = evaluate(d, offer)
    if (isMatch(d, offer, evaluation)) {
      matches.push({
        driverId: d.id, displayId: driverIds(d), typeLabel: typeInfo(d.type!).label, line: matchLine(d), evaluation, rows: publicRows(d),
        requested: interest(d)?.state === 'interested',
      })
    } else if (isHiring(offer)) {
      const reason = evaluation.checks.find((c) => c.must && !c.pass)?.label ?? 'Too few preferences met'
      blocked.set(reason, (blocked.get(reason) ?? 0) + 1)
    }
  }
  matches.sort((a, b) => b.evaluation.score - a.evaluation.score)
  return { matches, screened: pool.length, blocked: [...blocked].map(([reason, count]) => ({ reason, count })) }
}

export const getMatches = (offerId: string) =>
  request(() => {
    const me = requireCarrier()
    const db = readDb()
    const offer = db.offers.find((o) => o.id === offerId && o.carrierId === me.id)
    if (!offer) throw new ApiError('Offer not found.')
    return matchesFor(db, me.id, offer)
  })

/** Counts for the home page and the sidebar. */
export const getCarrierSummary = () =>
  request(() => {
    const me = requireCarrier()
    const db = readDb()
    const offers = db.offers.filter((o) => o.carrierId === me.id)
    const perOffer = offers.map((o) => {
      const m = matchesFor(db, me.id, o).matches
      return { offer: o, total: m.length, fresh: m.filter((x) => !x.requested).map((x) => x.driverId) }
    })
    return {
      offers: perOffer.map(({ offer, total, fresh }) => ({ offer, total, fresh: fresh.length })),
      newMatches: new Set(perOffer.flatMap((x) => x.fresh)).size,
      requested: db.interests.filter((i) => i.carrierId === me.id && i.state === 'interested' && db.drivers.some((d) => d.id === i.driverId && d.status === 'open')).length,
      inPipeline: db.applications.filter((a) => a.carrierId === me.id && !a.declined && !a.hiredOn).length,
      hired: db.applications.filter((a) => a.carrierId === me.id && a.hiredOn).length,
      openPositions: offers.filter(isHiring).reduce((n, o) => n + o.openings, 0),
      partnerRequests: db.partnerships.filter((p) => p.carrierId === me.id && p.state === 'pending').length,
    }
  })

export const answerMatch = ({ driverId, offerId, state }: { driverId: string; offerId: string; state: 'interested' | 'passed' }) =>
  request(() =>
    writeDb((db) => {
      const me = requireCarrier()
      const offer = db.offers.find((o) => o.id === offerId && o.carrierId === me.id)
      const d = db.drivers.find((x) => x.id === driverId)
      if (!offer || !d || !matchesFor(db, me.id, offer).matches.some((m) => m.driverId === driverId)) throw new ApiError('This driver is no longer available.')
      db.interests = [...db.interests.filter((i) => !(i.driverId === driverId && i.carrierId === me.id)), { driverId, carrierId: me.id, offerId, state, on: isoDay() }]
      record(db, me.id, `${driverIds(d)}: ${state === 'interested' ? `contact requested for ${offer.title}` : 'marked not a fit'}`)
    }),
  )

export const logProfileView = ({ driverId, offerId }: { driverId: string; offerId: string }) =>
  request(() =>
    writeDb((db) => {
      const me = requireCarrier()
      const offer = db.offers.find((o) => o.id === offerId && o.carrierId === me.id)
      const match = offer && matchesFor(db, me.id, offer).matches.find((m) => m.driverId === driverId)
      if (match) record(db, me.id, `${match.displayId}: anonymous profile viewed`)
    }),
  )

export interface PipelineItem {
  application: Application
  driver: { id: string; displayId: string; type: DriverType }
  offerTitle: string
  recruiterName: string
  /** Null once the access period is over, unless the driver was hired. */
  contacts: { name: string; phone: string; email: string }[] | null
}
export const listPipeline = () =>
  request(() => {
    const me = requireCarrier()
    const db = readDb()
    return db.applications.filter((a) => a.carrierId === me.id && !a.declined).flatMap((application): PipelineItem[] => {
      const d = db.drivers.find((x) => x.id === application.driverId)
      if (!d) return []
      const access = !!application.hiredOn || isoDay() <= application.contactUntil
      return [{
        application,
        driver: { id: d.id, displayId: driverIds(d), type: d.type! },
        offerTitle: db.offers.find((o) => o.id === application.offerId)?.title ?? 'Removed offer',
        recruiterName: db.workspaces.find((w) => w.id === d.recruiterId)?.name ?? '',
        contacts: access ? d.people.slice(0, typeInfo(d.type!).team ? 2 : 1).map(({ name, phone, email }) => ({ name, phone, email })) : null,
      }]
    })
  })

const ownApplication = (db: Db, driverId: string, carrierId: string) => {
  const app = db.applications.find((a) => a.driverId === driverId && a.carrierId === carrierId && !a.declined)
  if (!app) throw new ApiError('This driver is no longer in your pipeline.')
  return app
}
export const movePipeline = ({ driverId, stage }: { driverId: string; stage: number }) =>
  request(() =>
    writeDb((db) => {
      const me = requireCarrier()
      ownApplication(db, driverId, me.id)
      moveApplication(db, driverId, stage, me.name)
      record(db, me.id, `${driverId}: hiring stage changed`)
    }),
  )

export const declineDriver = (driverId: string) =>
  request(() =>
    writeDb((db) => {
      const me = requireCarrier()
      const app = ownApplication(db, driverId, me.id)
      if (app.hiredOn) throw new ApiError('This driver is already hired.')
      app.declined = true
      app.updatedBy = me.name
      record(db, me.id, `${driverId}: declined`)
    }),
  )

export const listPartners = () =>
  request(() => {
    const me = requireCarrier()
    const db = readDb()
    return db.partnerships.filter((p) => p.carrierId === me.id).map((p) => ({ ...p, name: db.workspaces.find((w) => w.id === p.recruiterId)?.name ?? '' }))
  })

export const answerPartner = ({ recruiterId, accept }: { recruiterId: string; accept: boolean }) =>
  request(() =>
    writeDb((db) => {
      const me = requireCarrier()
      const mine = (p: Db['partnerships'][number]) => p.carrierId === me.id && p.recruiterId === recruiterId
      if (accept) db.partnerships.filter(mine).forEach((p) => (p.state = 'active'))
      else db.partnerships = db.partnerships.filter((p) => !mine(p))
    }),
  )

export const listLog = () =>
  request(() => {
    const me = requireCarrier()
    return readDb().log.filter((e) => e.carrierId === me.id)
  })
