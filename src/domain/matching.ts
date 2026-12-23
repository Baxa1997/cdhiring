import { formatMonths, formatPay, months, typeInfo } from './driver'
import type { Driver, Offer, RequirementKey } from './types'

/** Open-to-work profiles reach a carrier only at this fit or better. */
export const ALERT_SCORE = 90
/** A recruiter can apply directly to a dedicated carrier only above this fit. */
export const DIRECT_APPLY_SCORE = 70
/** Share of preferences that has to be met. */
const MIN_PREFERENCES = 0.75

export interface Check {
  label: string
  need: string
  has: string
  must: boolean
  pass: boolean
}
export interface Evaluation {
  checks: Check[]
  /** Every must-have is met, and enough preferences. */
  eligible: boolean
  score: number
}

const any = (list: string[]) => (list.length ? list.join(', ') : 'Any')
const overlaps = (wanted: string[], has: string[]) => !wanted.length || wanted.some((x) => has.includes(x))

/**
 * Rule-based fit between a driver and an offer. Must-haves weigh double.
 * For teams, both drivers have to pass every personal requirement.
 */
export function evaluate(d: Driver, o: Offer): Evaluation {
  const checks: Check[] = []
  const add = (key: RequirementKey | null, label: string, need: string, has: string, pass: boolean) => {
    const level = key ? o.levels[key] : 'must'
    if (level !== 'off') checks.push({ label, need, has, pass, must: level === 'must' })
  }
  const p = d.profile
  const people = d.people.slice(0, d.type && typeInfo(d.type).team ? 2 : 1)
  const each = (fn: (x: (typeof people)[number]) => string | number | null) => people.map((x) => fn(x) ?? '—').join(' / ')

  add(null, 'Driver type', typeInfo(o.type).label, d.type ? typeInfo(d.type).label : '—', d.type === o.type)
  add(null, 'CDL class', o.classes.join(', '), p.cls || '—', o.classes.includes(p.cls))
  add('loads', 'Loads', any(o.loads), p.loads.join(', '), overlaps(o.loads, p.loads))
  add('exp', 'Experience', `${formatMonths(o.minExpMonths)} or more`, each((x) => formatMonths(months(x))), people.every((x) => months(x) >= o.minExpMonths))
  add('age', 'Minimum age', `${o.minAge} or older`, each((x) => x.age), people.every((x) => x.age !== null && x.age >= o.minAge))
  add('cdl', 'CDL state', any(o.cdlStates), each((x) => x.cdlState), people.every((x) => overlaps(o.cdlStates, [x.cdlState])))
  add('home', 'Home state', any(o.homeStates), each((x) => x.home), people.every((x) => overlaps(o.homeStates, [x.home])))
  add('mvr', 'MVR', o.mvr === 'Yes' ? 'Required' : 'Not required', each((x) => x.mvr), o.mvr !== 'Yes' || people.every((x) => x.mvr === 'Yes'))
  add('sap', 'SAP', any(o.sap), each((x) => x.sap), people.every((x) => overlaps(o.sap, [x.sap])))
  add('psp', 'PSP', o.psp === 'Yes' ? 'Required' : 'Not required', each((x) => x.psp), o.psp !== 'Yes' || people.every((x) => x.psp === 'Yes'))
  add('endorsements', 'Endorsements', any(o.endorsements), p.endorsements.join(', '), o.endorsements.every((x) => p.endorsements.includes(x)))
  add('pay', 'Pay', `Up to ${formatPay(o.pay, o.payUnit)}`, `Wants ${formatPay(p.pay, p.payUnit)}`, p.payUnit === o.payUnit && p.pay !== null && p.pay <= o.pay)
  add('miles', 'Weekly miles', `Up to ${o.miles}`, `Wants ${p.miles ?? '—'}`, p.miles !== null && p.miles <= o.miles)
  add('otr', 'OTR weeks', `${o.otr} or more`, String(p.otr ?? '—'), p.otr !== null && p.otr >= o.otr)
  add('ready', 'Ready date', o.neededBy ? `By ${o.neededBy}` : 'Any', p.readyDate || '—', !o.neededBy || (!!p.readyDate && p.readyDate <= o.neededBy))
  add('routes', 'Routes', any(o.routes), p.routes.join(', '), overlaps(o.routes, p.routes))
  if (typeInfo(o.type).owner) {
    add('truck', 'Truck year', `${o.minTruckYear} or newer`, String(p.truckYear ?? '—'), p.truckYear !== null && p.truckYear >= o.minTruckYear)
    add('plate', 'Own plate', o.plate === 'Yes' ? 'Required' : 'Not required', p.plate || '—', o.plate !== 'Yes' || p.plate === 'Yes')
  }

  const must = checks.filter((c) => c.must)
  const pref = checks.filter((c) => !c.must)
  const mustMet = must.filter((c) => c.pass).length
  const prefMet = pref.filter((c) => c.pass).length
  return {
    checks,
    eligible: mustMet === must.length && (!pref.length || prefMet / pref.length >= MIN_PREFERENCES),
    score: Math.round(((2 * mustMet + prefMet) / (2 * must.length + pref.length)) * 100),
  }
}

export const isHiring = (o: Offer) => o.active && o.openings > 0

export function isMatch(d: Driver, o: Offer, e = evaluate(d, o)) {
  return d.status === 'open' && d.consent && isHiring(o) && e.eligible && e.score >= ALERT_SCORE
}

export const matchLine = (d: Driver) =>
  [d.people.map((p) => p.cdlState).filter(Boolean).join('/'), d.people.map((p) => formatMonths(months(p))).join(' / '), formatPay(d.profile.pay, d.profile.payUnit)].join(' · ')


export const missedMusts = (e: Evaluation) => e.checks.filter((c) => c.must && !c.pass).map((c) => c.label)

/** Dedicated carriers may accept a near miss, but never another driver type or freight the driver cannot haul. */
export function suitsDedicated(d: Driver, o: Offer) {
  return isHiring(o) && o.type === d.type && overlaps(o.loads, d.profile.loads)
}
