import { formatMonths, formatPay, months, typeInfo } from './driver'
import type { AnonymousDriver, CheckKey, Evaluation, Offer } from './types'

/**
 * Wording for match results. The rules themselves run in the database
 * (app.evaluate in supabase/migrations), so carriers never receive hidden drivers.
 */

/** Set in apply_to_offer and get_driver. */
export const DIRECT_APPLY_SCORE = 70

export const CHECK_LABEL: Record<CheckKey, string> = {
  type: 'Driver type', class: 'CDL class', loads: 'Loads', exp: 'Experience', age: 'Minimum age', cdl: 'CDL state', home: 'Home state', mvr: 'MVR',
  sap: 'SAP', psp: 'PSP', endorsements: 'Endorsements', pay: 'Pay', miles: 'Weekly miles', otr: 'OTR weeks', ready: 'Ready date', routes: 'Routes',
  truck: 'Truck year', plate: 'Own plate',
}

const any = (list: string[]) => (list.length ? list.join(', ') : 'Any')
const required = (v: string) => (v === 'Yes' ? 'Required' : 'Not required')

/** What the offer asks for and what the driver has, in words. */
export function describeCheck(key: CheckKey, d: AnonymousDriver, o: Offer): { need: string; has: string } {
  const p = d.profile
  const each = (fn: (x: AnonymousDriver['people'][number]) => string | number | null) => d.people.map((x) => fn(x) ?? '—').join(' / ')
  switch (key) {
    case 'type': return { need: typeInfo(o.type).label, has: d.type ? typeInfo(d.type).label : '—' }
    case 'class': return { need: o.classes.join(', '), has: p.cls }
    case 'loads': return { need: any(o.loads), has: p.loads.join(', ') }
    case 'exp': return { need: `${formatMonths(o.minExpMonths)} or more`, has: each((x) => formatMonths(months(x))) }
    case 'age': return { need: `${o.minAge} or older`, has: each((x) => x.age) }
    case 'cdl': return { need: any(o.cdlStates), has: each((x) => x.cdlState) }
    case 'home': return { need: any(o.homeStates), has: each((x) => x.home) }
    case 'mvr': return { need: required(o.mvr), has: each((x) => x.mvr) }
    case 'sap': return { need: any(o.sap), has: each((x) => x.sap) }
    case 'psp': return { need: required(o.psp), has: each((x) => x.psp) }
    case 'endorsements': return { need: any(o.endorsements), has: p.endorsements.join(', ') }
    case 'pay': return { need: `Up to ${formatPay(o.pay, o.payUnit)}`, has: `Wants ${formatPay(p.pay, p.payUnit)}` }
    case 'miles': return { need: `Up to ${o.miles}`, has: `Wants ${p.miles}` }
    case 'otr': return { need: `${o.otr} or more`, has: String(p.otr) }
    case 'ready': return { need: o.neededBy ? `By ${o.neededBy}` : 'Any', has: p.readyDate }
    case 'routes': return { need: any(o.routes), has: p.routes.join(', ') }
    case 'truck': return { need: `${o.minTruckYear} or newer`, has: String(p.truckYear ?? '—') }
    case 'plate': return { need: required(o.plate), has: p.plate || '—' }
  }
}

export const isHiring = (o: Offer) => o.active && o.openings > 0

export const missedMusts = (e: Evaluation) => e.checks.filter((c) => c.must && !c.pass).map((c) => CHECK_LABEL[c.key])

export const matchLine = (d: AnonymousDriver) =>
  [d.people.map((p) => p.cdlState).join('/'), d.people.map((p) => formatMonths(months(p))).join(' / '), formatPay(d.profile.pay, d.profile.payUnit)].join(' · ')
