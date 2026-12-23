import { emptyPerson, emptyProfile, typeInfo } from '@/domain/driver'
import type {
  Application, CarrierWorkspace, Driver, DriverType, Interest, Level, LogEntry, Offer, Partnership, Person, Profile, RequirementKey, User, Workspace,
} from '@/domain/types'
import { isoDay } from '@/lib/date'

/** Every person and company here is made up. */
export interface Db {
  users: (User & { password: string })[]
  workspaces: Workspace[]
  drivers: Driver[]
  offers: Offer[]
  interests: Interest[]
  applications: Application[]
  partnerships: Partnership[]
  log: LogEntry[]
  nextDriver: number
  nextId: number
}

export const DEMO_EMAIL = 'demo@example.com'
export const DEMO_PASSWORD = 'demo1234'

export const defaultLevels = (): Record<RequirementKey, Level> => ({
  loads: 'must', exp: 'must', age: 'must', cdl: 'must', home: 'must', mvr: 'must', sap: 'must', psp: 'pref', endorsements: 'off',
  pay: 'pref', miles: 'pref', otr: 'pref', ready: 'pref', routes: 'pref', truck: 'must', plate: 'pref',
})
export const newOffer = (id: string, carrierId: string, title: string, type: DriverType, o: Partial<Offer> = {}): Offer => ({
  id, carrierId, title, type, active: true, openings: 1, classes: ['A'], loads: ['Dry van'], minExpMonths: 24, minAge: 23,
  cdlStates: [], homeStates: [], mvr: 'Yes', sap: ['No'], psp: 'Yes', endorsements: [],
  pay: typeInfo(type).owner ? 85 : 0.65, payUnit: typeInfo(type).owner ? '% of gross' : '$ per mile',
  miles: typeInfo(type).team ? 5200 : 2800, otr: 2, neededBy: isoDay(45), routes: ['OTR', 'Regional'], minTruckYear: 2016, plate: 'No',
  levels: defaultLevels(), ...o,
})

const carrier = (id: string, n: number, name: string, base: string, contact: [string, string], lease: CarrierWorkspace['lease'] = null): CarrierWorkspace => {
  const slug = name.toLowerCase().replace(/[^a-z]+/g, '-')
  return {
    kind: 'carrier', id, name, base, verified: true, usdot: `000000${n}`, mc: `000${n}${n}${n}`,
    contact: { name: contact[0], role: contact[1], phone: `(555) 555-01${n}${n}`, email: `hiring@${slug}.example` },
    telegram: `https://t.me/example_${slug}`, whatsapp: `https://chat.whatsapp.com/example-${slug}`, lease,
  }
}

const person = (name: string, phone: string, o: Partial<Person> = {}): Person => ({
  ...emptyPerson(), name, phone, email: `${name.split(' ')[0].toLowerCase()}@example.com`,
  expYears: 4, expMonths: 0, home: 'TX', cdlState: 'TX', mvr: 'Yes', sap: 'No', psp: 'Yes', age: 36, ...o,
})
const profile = (type: DriverType, o: Partial<Profile> = {}): Profile => {
  const { owner, team } = typeInfo(type)
  return {
    ...emptyProfile(), loads: ['Dry van', 'Reefer'], cls: 'A', miles: team ? 5000 : 2600, otr: 3, timeOff: '4 days after 3 weeks', endorsements: ['None'],
    pay: owner ? 85 : 0.62, payUnit: owner ? '% of gross' : '$ per mile', tax: owner ? '1099' : 'W2', routes: ['OTR', 'Regional'], readyDate: isoDay(10),
    truckYear: owner ? 2021 : null, plate: owner ? 'Yes' : '', laneNotes: owner ? 'Prefers Southeast and Midwest lanes' : '', ...o,
  }
}

export function seed(): Db {
  let n = 10241
  const drivers: Driver[] = []
  const add = (o: Partial<Driver>) => {
    drivers.push({
      id: `DRV-${n++}`, coDriverId: null, recruiterId: 'ws-recruiter', type: null, people: [emptyPerson()], profile: emptyProfile(), extra: {},
      consent: false, status: 'new', missedCalls: 0, lastMissedOn: null, createdOn: isoDay(-3), ...o,
    })
    if (o.type && typeInfo(o.type).team) drivers[drivers.length - 1].coDriverId = `DRV-${n++}`
    return drivers[drivers.length - 1].id
  }
  const lead = (name: string, phone: string, home: string, email = '', extra = {}) =>
    ({ people: [{ ...emptyPerson(), name, phone, email, home }], extra })
  const ready = (type: DriverType, people: Person[], status: Driver['status'], p?: Partial<Profile>) =>
    ({ type, people, profile: profile(type, p), consent: true, status })

  // Call finished, only the driver's agreement is missing.
  add({ ...ready('company_solo', [person('Marcus Hill', '(214) 555-0142')], 'new'), consent: false, extra: { Source: 'Facebook' } })
  add(lead('Dana Ortiz', '(404) 555-0167', 'GA', 'dana@example.com', { Source: 'Referral' }))
  add(lead('Sergey Kim', '(312) 555-0119', 'IL', '', { Source: 'Job board' }))
  const andre = add(ready('company_solo', [person('Andre Brooks', '(901) 555-0183')], 'open'))
  const lena = add(ready('company_solo', [person('Lena Fox', '(918) 555-0128', { expYears: 7, home: 'OK', cdlState: 'OK', age: 47 })], 'open', { loads: ['Reefer'], pay: 0.6 }))
  add(ready('owner_solo', [person('Victor Hayes', '(615) 555-0190', { home: 'TN', cdlState: 'TN' })], 'open', { loads: ['Flatbed', 'Stepdeck'], pay: 84 }))
  add(ready('company_team', [person('Maria Lopez', '(480) 555-0102', { home: 'GA', cdlState: 'GA' }), person('Daniel Lopez', '(480) 555-0103', { home: 'GA', cdlState: 'GA', age: 33 })], 'open', { loads: ['Amazon', 'Dry van'], pay: 0.7 }))
  add({ ...lead('Luis Romero', '(602) 555-0175', 'AZ', 'luis@example.com'), status: 'voicemail', missedCalls: 1, lastMissedOn: isoDay(-1) })
  add({ ...lead('Priya Nair', '(713) 555-0126', 'TX', 'priya@example.com'), status: 'no_answer', missedCalls: 2, lastMissedOn: isoDay(-1) })
  const tasha = add(ready('company_solo', [person('Tasha Green', '(615) 555-0131', { home: 'TN', cdlState: 'TN' })], 'applied'))
  const ray = add(ready('owner_solo', [person('Ray Dunn', '(405) 555-0144', { home: 'OK', cdlState: 'OK' })], 'applied', { loads: ['Flatbed'] }))
  const mo = add(ready('company_team', [person('Mo Reed', '(901) 555-0177'), person('Nina Reed', '(901) 555-0178', { age: 31 })], 'applied'))

  const south = ['TX', 'OK', 'AR', 'LA', 'NM']
  const offers = [
    newOffer('of-1', 'ws-northline', 'OTR dry van and reefer', 'company_solo', { openings: 3, loads: ['Dry van', 'Reefer'], minExpMonths: 12, sap: ['No', 'Completed'] }),
    newOffer('of-2', 'ws-northline', 'Dry van teams', 'company_team', { minExpMonths: 12, pay: 0.72 }),
    newOffer('of-3', 'ws-bluemesa', 'Regional reefer, South', 'company_solo', { openings: 2, loads: ['Reefer'], cdlStates: south, homeStates: south }),
    newOffer('of-4', 'ws-harbor', 'Amazon and dry van teams', 'company_team', { openings: 4, loads: ['Amazon', 'Dry van'], minExpMonths: 12, minAge: 21, pay: 0.8, sap: ['No', 'Completed'] }),
    newOffer('of-5', 'ws-prairie', 'Owner operators, 88% of gross', 'owner_solo', { openings: 5, loads: ['Dry van', 'Reefer', 'Flatbed'], minAge: 25, pay: 88, miles: 3000 }),
    newOffer('of-6', 'ws-prairie', 'Owner operator teams', 'owner_team', { openings: 2, loads: ['Dry van', 'Reefer'], minAge: 25, pay: 88 }),
    newOffer('of-7', 'ws-summit', 'Flatbed company driver', 'company_solo', { openings: 2, loads: ['Flatbed', 'Stepdeck', 'Conestoga'], pay: 0.68, sap: ['No', 'Completed'] }),
    newOffer('of-8', 'ws-summit', 'Flatbed lease-on', 'owner_solo', { openings: 2, loads: ['Flatbed', 'Stepdeck', 'Conestoga'] }),
    newOffer('of-9', 'ws-freshstart', 'Dry van, SAP drivers welcome', 'company_solo', { openings: 6, classes: ['A', 'B'], minExpMonths: 6, minAge: 21, pay: 0.55, sap: ['No', 'Step 6', 'Completed'] }),
  ]
  const application = (driverId: string, carrierId: string, offerId: string, stage: number, updatedBy: string, hiredOn: string | null = null): Application =>
    ({ driverId, carrierId, offerId, stage, updatedBy, declined: false, appliedOn: isoDay(-6), contactUntil: isoDay(8), hiredOn })

  return {
    users: [{
      id: 'user-demo', name: 'Demo User', email: DEMO_EMAIL, password: DEMO_PASSWORD,
      workspaceIds: ['ws-recruiter', 'ws-northline', 'ws-bluemesa', 'ws-harbor', 'ws-prairie', 'ws-summit', 'ws-freshstart'],
    }],
    workspaces: [
      { kind: 'recruiter', id: 'ws-recruiter', name: 'Roadway Recruiting' },
      carrier('ws-northline', 1, 'Northline Freight', 'Nashville, TN', ['Jordan Pike', 'Driver recruiting manager']),
      carrier('ws-bluemesa', 2, 'Blue Mesa Carriers', 'Dallas, TX', ['Alma Reyes', 'Fleet manager']),
      carrier('ws-harbor', 3, 'Harbor Team Lines', 'Savannah, GA', ['Chris Doyle', 'Team operations lead']),
      carrier('ws-prairie', 4, 'Prairie Lease-On', 'Omaha, NE', ['Dale Whitman', 'Owner operator desk'],
        { weekly: 420, term: '12 months', note: 'Truck and trailer provided. Weekly payment is taken from the settlement.' }),
      carrier('ws-summit', 5, 'Summit Flatbed', 'Denver, CO', ['Mia Larsen', 'Recruiting lead'],
        { weekly: 390, term: '18 months', note: 'Lease-purchase on a flatbed tractor. Ownership after the last payment.' }),
      carrier('ws-freshstart', 6, 'Fresh Start Transport', 'Columbus, OH', ['Sam Okafor', 'Second-chance hiring']),
    ],
    drivers,
    offers,
    interests: [
      { driverId: andre, carrierId: 'ws-northline', offerId: 'of-1', state: 'interested', on: isoDay(-1) },
      { driverId: andre, carrierId: 'ws-bluemesa', offerId: 'of-3', state: 'interested', on: isoDay() },
      { driverId: lena, carrierId: 'ws-bluemesa', offerId: 'of-3', state: 'interested', on: isoDay() },
    ],
    applications: [
      application(tasha, 'ws-northline', 'of-1', 1, 'Northline Freight'),
      application(ray, 'ws-prairie', 'of-5', 0, 'Roadway Recruiting'),
      application(mo, 'ws-harbor', 'of-4', 5, 'Harbor Team Lines', isoDay(-1)),
    ],
    partnerships: ['ws-northline', 'ws-prairie', 'ws-summit'].map((carrierId) => ({ recruiterId: 'ws-recruiter', carrierId, state: 'active' })),
    log: [],
    nextDriver: n,
    nextId: 100,
  }
}
