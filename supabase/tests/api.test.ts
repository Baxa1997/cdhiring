import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as admin from '@/api/admin'
import * as auth from '@/api/auth'
import * as carrier from '@/api/carrier'
import { call, isDemo, setWorkspaceId, supabase } from '@/api/client'
import * as recruiter from '@/api/recruiter'
import { database } from '@/demo/client'
import { isoDay } from '@/lib/date'

// `npm test` runs this file against the demo database, `npm run test:db` against local Supabase.
// Direct access as the database owner, to prepare data. Local only.
const pg = isDemo ? null : new Client('postgresql://postgres:postgres@127.0.0.1:54322/postgres')
const db = {
  async query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> {
    if (pg) return pg.query(sql, params)
    const demo = await database()
    if (params) return demo.query(sql, params)
    return { rows: (await demo.exec(sql)).at(-1)?.rows ?? [] }
  },
}
const seed = readFileSync(new URL('../seed.sql', import.meta.url), 'utf8')

const ws = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
const offer = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const [RECRUITER, NORTHLINE, BLUE_MESA, HARBOR, LONE_PINE] = [0, 1, 2, 3, 7].map(ws)
const [MARCUS, DANA, ANDRE, LENA, VICTOR, MARIA, LUIS, TASHA, MO] = ['9001', '9002', '9004', '9005', '9006', '9007', '9009', '9011', '9013'].map((n) => `DRV-${n}`)

const demo = { email: 'demo@example.com', password: 'demo1234' }
const matchIds = async (n: number) => (await carrier.getMatches(offer(n))).matches.map((m) => m.driver.id)
const andreMatch = async () => (await carrier.getMatches(offer(1))).matches.find((m) => m.driver.id === ANDRE)
const edit = async (id: string, change: (d: recruiter.DriverPatch) => void) => {
  const { type, people, profile, consent } = (await recruiter.getDriver(id)).driver
  const patch = { type, people, profile, consent }
  change(patch)
  await recruiter.updateDriver({ id, patch })
}

beforeAll(async () => {
  await pg?.connect()
  // The seed creates the demo login again, with its original password.
  await db.query(`delete from auth.users where email like '%@test.example' or email = 'demo@example.com'`)
  // A second, unrelated recruiter and an unverified carrier.
  for (const [n, kind] of ['recruiter', 'carrier'].entries())
    await db.query(
      `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
       values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, extensions.crypt('password1', extensions.gen_salt('bf', 4)), now(), '{"provider":"email"}', $3, now(), now(), '', '', '', '')`,
      [`00000000-0000-4000-8000-00000000010${n}`, `${kind}@test.example`, { name: 'Other', kind, company: 'Other Co', usdot: '123', mc: '456', verified: true }],
    )
})
afterAll(async () => {
  await db.query(`delete from auth.users where email like '%@test.example'`)
  await pg?.end()
})
beforeEach(async () => {
  await db.query('begin; truncate app.questions, app.calls, app.placements, app.past_submissions, app.drivers, app.offers, app.interests, app.applications, app.partnerships, app.access_log; delete from app.workspaces where id::text like \'00000000-0000-4000-9000-%\'')
  await db.query(`${seed}; commit`)
  if ((await auth.getMe())?.user.email !== demo.email) await auth.login(demo)
  setWorkspaceId(RECRUITER)
})

describe('access', () => {
  it('rejects a wrong password', async () => {
    await expect(auth.login({ ...demo, password: 'nope' })).rejects.toThrow('incorrect')
  })
  it.skipIf(isDemo)('hides the tables from the API', async () => {
    for (const schema of ['public', 'app'] as const) {
      const { data, error } = await supabase.schema(schema as 'public').from('drivers').select()
      expect(error).toBeTruthy()
      expect(data).toBeNull()
    }
  })
  it('keeps recruiter functions from carriers and the other way round', async () => {
    setWorkspaceId(NORTHLINE)
    await expect(recruiter.listDrivers()).rejects.toThrow('recruiter workspace')
    setWorkspaceId(RECRUITER)
    await expect(carrier.listOffers()).rejects.toThrow('carrier workspace')
  })
  it('gives a signed-out visitor nothing', async () => {
    const { rows } = await db.query(`select proname, has_function_privilege('anon', p.oid, 'execute') as anon, coalesce('search_path=""' = any (proconfig), false) as pinned from pg_proc p where pronamespace = 'public'::regnamespace and prosecdef`)
    expect(rows.length).toBeGreaterThan(25)
    expect(rows.filter((r) => r.anon || !r.pinned)).toEqual([])
    await auth.logout()
    await expect(call('list_drivers', { p_workspace: RECRUITER })).rejects.toThrow()
  })
  it("refuses another company's workspace and drivers", async () => {
    await auth.login({ email: 'recruiter@test.example', password: 'password1' })
    await expect(call('list_drivers', { p_workspace: RECRUITER })).rejects.toThrow('not a member')
    setWorkspaceId((await auth.getMe())!.workspace!.id)
    expect(await recruiter.listDrivers()).toEqual([])
    await expect(recruiter.getDriver(ANDRE)).rejects.toThrow('not found')
    await expect(recruiter.deleteDriver(ANDRE)).rejects.toThrow('not found')
    await expect(recruiter.moveSubmission({ driverId: TASHA, stage: 2 })).rejects.toThrow('not in the hiring pipeline')
  })
  it('never lets a carrier verify itself', async () => {
    // The sign-up metadata above already claimed verified: true.
    await auth.login({ email: 'carrier@test.example', password: 'password1' })
    const me = await auth.getMe()
    expect(me!.workspace).toMatchObject({ kind: 'carrier', verified: false })
    await auth.updateWorkspace({ base: 'Reno, NV', verified: true } as auth.WorkspacePatch)
    expect((await auth.getMe())!.workspace).toMatchObject({ base: 'Reno, NV', verified: false })
    await expect(carrier.listOffers()).rejects.toThrow('not verified')
  })
  it('refuses unsafe links in a company profile', async () => {
    setWorkspaceId(NORTHLINE)
    await expect(auth.updateWorkspace({ telegram: 'javascript:alert(1)' })).rejects.toThrow()
  })
  it("refuses another carrier's offer", async () => {
    setWorkspaceId(BLUE_MESA)
    await expect(carrier.getMatches(offer(1))).rejects.toThrow('Offer not found')
  })
})

describe('matching', () => {
  beforeEach(() => setWorkspaceId(NORTHLINE))
  const change = async (id: string, fn: (d: recruiter.DriverPatch) => void) => {
    setWorkspaceId(RECRUITER)
    await edit(id, fn)
    setWorkspaceId(NORTHLINE)
  }
  const setLevels = async (n: number, levels: object, rest = {}) => {
    const o = (await carrier.listOffers()).find((x) => x.id === offer(n))!
    await carrier.saveOffer({ ...o, ...rest, levels: { ...o.levels, ...levels } })
  }

  it('gives a full score when everything fits', async () => {
    expect((await andreMatch())!.evaluation).toMatchObject({ eligible: true, score: 100 })
  })
  it('hides a driver who misses one must-have, and counts the reason', async () => {
    await change(ANDRE, (d) => { d.people[0].sap = 'Step 6' })
    expect(await andreMatch()).toBeUndefined()
    expect((await carrier.getMatches(offer(1))).blocked).toContainEqual({ key: 'sap', count: 1 })
    await setLevels(1, { sap: 'off' })
    expect(await andreMatch()).toBeDefined()
  })
  it('only lowers the score for a missed preference', async () => {
    await change(ANDRE, (d) => { d.profile.pay = 0.9 })
    const m = await andreMatch()
    expect(m!.evaluation.score).toBeLessThan(100)
    expect(m!.evaluation.checks.find((c) => c.key === 'pay')).toEqual({ key: 'pay', must: false, pass: false })
  })
  it('does not compare pay across units', async () => {
    await change(ANDRE, (d) => { d.profile.payUnit = '% of gross'; d.profile.pay = 0.1 })
    expect((await andreMatch())!.evaluation.checks.find((c) => c.key === 'pay')!.pass).toBe(false)
  })
  it('needs both team drivers to qualify', async () => {
    expect(await matchIds(2)).toEqual([MARIA])
    await change(MARIA, (d) => { d.people[1].expYears = 0 })
    expect(await matchIds(2)).toEqual([])
  })
  it('shows nothing for a paused or full offer', async () => {
    await setLevels(1, {}, { openings: 0 })
    expect(await matchIds(1)).toEqual([])
    await setLevels(1, {}, { openings: 1, active: false })
    expect(await matchIds(1)).toEqual([])
  })
  it('refuses an offer with a missing requirement', async () => {
    await expect(setLevels(1, {}, { pay: null })).rejects.toThrow('every requirement')
    await expect(setLevels(1, { pay: 'whatever' })).rejects.toThrow('how much')
  })
})

describe('from open to work to hired', () => {
  it('sends no contact details until the recruiter applies', async () => {
    await edit(ANDRE, (d) => { d.profile.timeOff = 'Andre, call (901) 555-0183 or a@b.com, 3 days' })
    setWorkspaceId(NORTHLINE)
    const m = await andreMatch()
    expect(m!.driver.profile.timeOff).toContain('3 days')
    expect(JSON.stringify(await carrier.getMatches(offer(1)))).not.toMatch(/andre|brooks|555\D01|@/i)
    expect(JSON.stringify(await carrier.getCarrierSummary())).not.toMatch(/andre|brooks/i)

    setWorkspaceId(RECRUITER)
    await recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })
    setWorkspaceId(NORTHLINE)
    expect((await carrier.listPipeline()).find((p) => p.driver.id === ANDRE)!.contacts![0].name).toBe('Andre Brooks')
    // The other interested carrier loses the match.
    setWorkspaceId(BLUE_MESA)
    expect(await matchIds(3)).not.toContain(ANDRE)
    expect(await carrier.listPipeline()).toEqual([])
  })
  it('hides words that only contain a name less eagerly', async () => {
    await edit(VICTOR, (d) => { d.profile.laneNotes = 'Victorville with Victor, I-40' })
    expect((await recruiter.getDriver(VICTOR)).publicProfile!.profile.laneNotes).toBe('Victorville with [hidden], I-40')
  })
  it('needs consent and a complete profile', async () => {
    await expect(recruiter.openToWork(MARCUS)).rejects.toThrow('agree')
    await expect(recruiter.openToWork(DANA)).rejects.toThrow('every field')
    await edit(MARCUS, (d) => { d.consent = true })
    expect(await recruiter.openToWork(MARCUS)).toBe(3)
  })
  it('submits a driver only once, even with two clicks at the same time', async () => {
    const results = await Promise.allSettled([1, 3].map((n) => recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(n) })))
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
  })
  it('refuses a carrier that neither asked nor is dedicated, or hauls other freight', async () => {
    await expect(recruiter.applyToOffer({ driverId: MARIA, offerId: offer(4) })).rejects.toThrow('did not ask')
    await expect(recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(7) })).rejects.toThrow('did not ask')
    expect((await recruiter.getDriver(ANDRE)).dedicated.map((x) => x.carrier.name)).toEqual(['Northline Freight'])
  })
  it('fills an opening when hired and frees it when moved back', async () => {
    const openings = async () => (await db.query('select openings from app.offers where id = $1', [offer(1)])).rows[0].openings
    await recruiter.moveSubmission({ driverId: TASHA, stage: 5 })
    expect(await openings()).toBe(2)
    await expect(recruiter.endSubmission(TASHA)).rejects.toThrow('already hired')
    await recruiter.moveSubmission({ driverId: TASHA, stage: 4 })
    expect(await openings()).toBe(3)
    setWorkspaceId(NORTHLINE)
    await expect(carrier.movePipeline({ driverId: TASHA, stage: 6 })).rejects.toThrow('Unknown')
  })
  it('locks contacts again after the access period', async () => {
    await db.query(`update app.applications set contact_until = '2020-01-01'`)
    setWorkspaceId(NORTHLINE)
    expect((await carrier.listPipeline())[0].contacts).toBeNull()
    setWorkspaceId(HARBOR) // hired
    expect((await carrier.listPipeline())[0].contacts).toHaveLength(2)
  })
  it('returns a declined driver to open to work, hidden from that carrier', async () => {
    setWorkspaceId(NORTHLINE)
    await carrier.declineDriver({ driverId: TASHA, reason: 'Driving record. Two tickets.' })
    expect(await carrier.listPipeline()).toEqual([])
    setWorkspaceId(RECRUITER)
    await recruiter.endSubmission(TASHA)
    expect((await recruiter.getDriver(TASHA)).driver.status).toBe('open')
    setWorkspaceId(NORTHLINE)
    expect(await matchIds(1)).not.toContain(TASHA)
  })
  it('removes a profile from carriers when consent is withdrawn', async () => {
    await edit(ANDRE, (d) => { d.consent = false })
    expect((await recruiter.getDriver(ANDRE)).driver.status).toBe('new')
    setWorkspaceId(NORTHLINE)
    expect(await matchIds(1)).not.toContain(ANDRE)
    await expect(carrier.answerMatch({ driverId: ANDRE, offerId: offer(1), state: 'interested' })).rejects.toThrow('no longer available')
  })
  it('keeps a shared profile complete', async () => {
    await expect(edit(ANDRE, (d) => { d.profile.pay = null })).rejects.toThrow('stay complete')
  })
  it('counts missed calls once a day', async () => {
    await recruiter.recordMissedCall({ id: DANA, status: 'voicemail' })
    await recruiter.recordMissedCall({ id: DANA, status: 'no_answer' })
    expect((await recruiter.getDriver(DANA)).driver).toMatchObject({ status: 'no_answer', missedCalls: 1, lastMissedOn: isoDay() })
    await recruiter.recordMissedCall({ id: LUIS, status: 'voicemail' })
    expect((await recruiter.getDriver(LUIS)).driver.missedCalls).toBe(2)
  })
})

describe('after the submission', () => {
  const SECOND = { email: 'recruiter@test.example', password: 'password1' }
  const hired = async () => (await recruiter.listPlacements()).filter((p) => !p.leftOn).map((p) => p.driverId)
  const contacts = async (id: string) => (await carrier.listPipeline()).find((p) => p.driver.id === id)?.contacts
  const openings = async (n: number) => (await db.query('select openings from app.offers where id = $1', [offer(n)])).rows[0].openings
  /** Gives another recruiter a lead with the same phone number, written differently. */
  const secondRecruiter = async () => {
    await auth.login(SECOND)
    const id = (await auth.getMe())!.workspace!.id
    const { rows } = await db.query(
      `insert into app.drivers (recruiter_id, type, people, profile, consent, status)
       select $1, type, jsonb_set(jsonb_set(people, '{0,phone}', '"+1 901-555-0183"'), '{0,name}', '"A. Brooks"'), profile, true, 'open' from app.drivers where id = $2 returning id`, [id, ANDRE])
    await db.query(`insert into app.partnerships values ($1, $2, 'active')`, [id, NORTHLINE])
    setWorkspaceId(id)
    return { id, copy: rows[0].id as string }
  }

  it('lets only the recruiter extend contact access', async () => {
    await db.query(`update app.applications set contact_until = '2020-01-01' where driver_id = $1`, [TASHA])
    setWorkspaceId(NORTHLINE)
    expect(await contacts(TASHA)).toBeNull()
    await expect(recruiter.extendContact(TASHA)).rejects.toThrow('recruiter workspace')
    setWorkspaceId(RECRUITER)
    await recruiter.extendContact(TASHA)
    const { contactUntil } = (await recruiter.getDriver(TASHA)).application!.application
    expect((await db.query(`select ($1::date - app.today()) as days`, [contactUntil])).rows[0].days).toBe(recruiter.CONTACT_DAYS)
    setWorkspaceId(NORTHLINE)
    expect(await contacts(TASHA)).toHaveLength(1)
    await carrier.declineDriver({ driverId: TASHA, reason: 'Other' })
    setWorkspaceId(RECRUITER)
    await expect(recruiter.extendContact(TASHA)).rejects.toThrow('not in the hiring process')
    await expect(recruiter.extendContact(ANDRE)).rejects.toThrow('not in the hiring process')
  })
  it('can submit again after a withdrawal or a rejection, but not after a decline', async () => {
    await db.query('delete from app.partnerships')
    await recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })
    await recruiter.endSubmission(ANDRE)
    setWorkspaceId(NORTHLINE)
    expect(await matchIds(1)).not.toContain(ANDRE)
    setWorkspaceId(RECRUITER)
    const detail = await recruiter.getDriver(ANDRE)
    expect(detail.rejected).toMatchObject([{ carrier: { id: NORTHLINE }, canApply: true, taken: false }])
    expect(detail.past).toMatchObject([{ carrierName: 'Northline Freight', outcome: 'withdrawn', reason: '' }])
    await recruiter.rejectInterest({ driverId: ANDRE, carrierId: BLUE_MESA })
    expect((await recruiter.getDriver(ANDRE)).rejected).toHaveLength(2)

    await recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })
    setWorkspaceId(NORTHLINE)
    await carrier.declineDriver({ driverId: ANDRE, reason: 'Position filled' })
    setWorkspaceId(RECRUITER)
    await recruiter.endSubmission(ANDRE)
    expect((await recruiter.getDriver(ANDRE)).rejected.map((x) => x.carrier.id)).toEqual([BLUE_MESA])
    await expect(recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })).rejects.toThrow('did not ask')
  })
  it('tells the recruiter why a carrier declined, and keeps the reason', async () => {
    setWorkspaceId(NORTHLINE)
    await expect(carrier.declineDriver({ driverId: TASHA, reason: ' ' })).rejects.toThrow('reason')
    await carrier.declineDriver({ driverId: TASHA, reason: 'Driving record' })
    setWorkspaceId(RECRUITER)
    expect((await recruiter.listSubmissions()).find((s) => s.driver.id === TASHA)!.application).toMatchObject({ declined: true, declineReason: 'Driving record' })
    await recruiter.endSubmission(TASHA)
    expect((await recruiter.getDriver(TASHA)).past).toMatchObject([{ outcome: 'declined', reason: 'Driving record' }])
  })
  it('keeps the placement when the profile is deleted, without contact details', async () => {
    await recruiter.moveSubmission({ driverId: TASHA, stage: 5 })
    expect(await hired()).toEqual([TASHA, MO])
    await recruiter.deleteDriver(TASHA)
    expect((await recruiter.listPlacements())[0]).toMatchObject({ driverId: TASHA, driverName: 'Tasha Green', carrierName: 'Northline Freight', offerTitle: 'OTR dry van and reefer', leftOn: null, hasProfile: false })
    expect(JSON.stringify((await db.query('select * from app.placements where driver_id = $1', [TASHA])).rows)).not.toMatch(/555|@/)
    setWorkspaceId(NORTHLINE)
    await expect(recruiter.listPlacements()).rejects.toThrow('recruiter workspace')
  })
  it('removes the placement when a hire was a mistake', async () => {
    await recruiter.moveSubmission({ driverId: TASHA, stage: 5 })
    await recruiter.moveSubmission({ driverId: TASHA, stage: 4 })
    expect(await hired()).toEqual([MO])
  })
  it('lets a carrier hire, but not take the hire back', async () => {
    setWorkspaceId(NORTHLINE)
    await carrier.movePipeline({ driverId: TASHA, stage: 5 })
    for (const stage of [0, 4]) await expect(carrier.movePipeline({ driverId: TASHA, stage })).rejects.toThrow('Only the recruiter can undo a hire')
    await expect(carrier.declineDriver({ driverId: TASHA, reason: 'Other' })).rejects.toThrow('already hired')
    setWorkspaceId(RECRUITER)
    expect(await hired()).toEqual([TASHA, MO])
    expect(await openings(1)).toBe(2)
    await recruiter.moveSubmission({ driverId: TASHA, stage: 4 })
    expect(await hired()).toEqual([MO])
  })
  it('gives back an opening only if the hire took one', async () => {
    await db.query('update app.offers set openings = 0 where id = $1', [offer(1)])
    await recruiter.moveSubmission({ driverId: TASHA, stage: 5 })
    await recruiter.moveSubmission({ driverId: TASHA, stage: 4 })
    expect(await openings(1)).toBe(0)
  })
  it('brings a driver who left the job back as a lead', async () => {
    const { hiredOn } = (await recruiter.listPlacements()).find((p) => p.driverId === MO)!
    await expect(recruiter.endPlacement({ driverId: MO, leftOn: '2020-01-01' })).rejects.toThrow('between the hire and today')
    await expect(recruiter.endPlacement({ driverId: MO, leftOn: '2099-01-01' })).rejects.toThrow('between the hire and today')
    await expect(recruiter.endPlacement({ driverId: TASHA, leftOn: isoDay() })).rejects.toThrow('not hired')
    const before = await openings(4)
    await recruiter.endPlacement({ driverId: MO, leftOn: hiredOn })
    expect((await recruiter.listPlacements()).find((p) => p.driverId === MO)).toMatchObject({ hiredOn, leftOn: hiredOn, hasProfile: true })
    const { driver, application, past } = await recruiter.getDriver(MO)
    expect(driver).toMatchObject({ status: 'new', consent: false })
    expect(application).toBeNull()
    expect(past).toMatchObject([{ carrierName: 'Harbor Team Lines', outcome: 'left' }])
    expect(await openings(4)).toBe(before)
    await expect(recruiter.openToWork(MO)).rejects.toThrow('agree')
    await edit(MO, (d) => { d.consent = true })
    await recruiter.openToWork(MO)
    setWorkspaceId(HARBOR)
    expect(await carrier.listPipeline()).toEqual([])
    expect(await matchIds(4)).not.toContain(MO)
  })
  it('can hire the same driver twice', async () => {
    await recruiter.endPlacement({ driverId: MO, leftOn: isoDay() })
    await db.query(`insert into app.partnerships values ($1, $2, 'active')`, [RECRUITER, HARBOR])
    await edit(MO, (d) => { d.consent = true })
    await recruiter.applyToOffer({ driverId: MO, offerId: offer(4) })
    await recruiter.moveSubmission({ driverId: MO, stage: 5 })
    expect((await recruiter.listPlacements()).filter((p) => p.driverId === MO).map((p) => !!p.leftOn)).toEqual([false, true])
  })
  it('keeps a driver with the recruiter who submitted first', async () => {
    await recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })
    const { id, copy } = await secondRecruiter()
    expect((await recruiter.getDriver(copy)).dedicated).toMatchObject([{ carrier: { id: NORTHLINE }, canApply: false, taken: true }])
    expect((await recruiter.getDriver(copy)).alerted).not.toContain('Northline Freight')
    await expect(recruiter.applyToOffer({ driverId: copy, offerId: offer(1) })).rejects.toThrow('Another recruiter already submitted')

    // Still so after the first submission is over, but not at other carriers.
    await auth.login(demo)
    setWorkspaceId(NORTHLINE)
    expect(await matchIds(1)).not.toContain(copy)
    await carrier.declineDriver({ driverId: ANDRE, reason: 'Position filled' })
    setWorkspaceId(BLUE_MESA)
    expect(await matchIds(3)).toContain(copy)
    setWorkspaceId(RECRUITER)
    await recruiter.endSubmission(ANDRE)
    await auth.login(SECOND)
    setWorkspaceId(id)
    await expect(recruiter.applyToOffer({ driverId: copy, offerId: offer(1) })).rejects.toThrow('Another recruiter already submitted')

    // The first recruiter gave the driver up.
    await db.query('delete from app.drivers where id = $1', [ANDRE])
    await recruiter.applyToOffer({ driverId: copy, offerId: offer(1) })
    await recruiter.deleteDriver(copy)
  })
  it('refuses a phone number that another driver already has', async () => {
    await expect(edit(DANA, (d) => { d.people[0].phone = '1 (901) 555.0183' })).rejects.toThrow('Andre Brooks (DRV-9004) already has this phone number')
    await edit(DANA, (d) => { d.people[0].phone = '404-555-0167' })
    await edit(DANA, (d) => { d.people[0].phone = '(404) 555-0199' })
    // Two profiles that already share a number stay editable.
    await db.query(`update app.drivers set people = jsonb_set(people, '{0,phone}', '"(901) 555-0183"') where id = $1`, [DANA])
    await edit(DANA, (d) => { d.people[0].name = 'Dana O.' })
  })
})

describe('questions from carriers', () => {
  // The sample data has an open question from Northline about Andre, and an unread answer for Blue Mesa about Lena.
  const as = async <T,>(workspace: string, run: () => Promise<T>) => {
    setWorkspaceId(workspace)
    try { return await run() } finally { setWorkspaceId(RECRUITER) }
  }
  const questions = async (id = ANDRE) => (await recruiter.getDriver(id)).questions
  const listed = async (id = ANDRE) => (await recruiter.listDrivers()).find((d) => d.id === id)!.questions
  const asked = () => as(NORTHLINE, async () => (await andreMatch())!.questions)
  const ask = (question = 'Any tickets?') => as(NORTHLINE, () => carrier.askQuestion({ driverId: ANDRE, offerId: offer(1), question }))
  const answer = async (text: string) => recruiter.answerQuestion({ id: (await questions())[0].id, answer: text })

  it('goes from the carrier to the recruiter and back', async () => {
    expect(await questions()).toMatchObject([{ carrierId: NORTHLINE, carrierName: 'Northline Freight', offerTitle: 'OTR dry van and reefer', answer: null }])
    expect(await listed()).toBe(1)
    await expect(ask()).rejects.toThrow('still waiting')
    await answer('Yes, five winters.')
    expect(await listed()).toBe(0)
    expect(await asked()).toMatchObject([{ answer: 'Yes, five winters.', fresh: true }])
    expect(await as(NORTHLINE, carrier.getCarrierSummary)).toMatchObject({ newAnswers: 1, offers: [{ answers: 1 }, { answers: 0 }] })

    await as(NORTHLINE, () => carrier.readAnswers(ANDRE))
    expect(await asked()).toMatchObject([{ fresh: false }])
    expect((await as(NORTHLINE, carrier.getCarrierSummary)).newAnswers).toBe(0)
    // A corrected answer is new again, and the next question is possible.
    await answer('Yes, six winters.')
    expect(await asked()).toMatchObject([{ answer: 'Yes, six winters.', fresh: true }])
    await ask()
    expect((await questions()).map((q) => q.question)).toEqual(['Any tickets?', 'Is this driver fine with the Northeast in winter?'])
    expect((await as(NORTHLINE, carrier.listLog))[0].text).toBe(`${ANDRE}: question sent to the recruiter`)
  })
  it('takes names and contact details out of an answer', async () => {
    await answer('Yes. Call Andre Brooks at (901) 555-0183 or andre@example.com.')
    expect((await questions())[0].answer).toMatch(/^Yes\. Call \[hidden\] \[hidden\] at \[hidden\] or \[hidden\]/)
    expect(JSON.stringify(await asked())).not.toMatch(/andre|brooks|555\D01|@/i)
    // Also when the name was corrected after the answer.
    await answer('Ask for Andy.')
    await edit(ANDRE, (d) => { d.people[0].name = 'Andy Brooks' })
    expect((await asked())[0].answer).toBe('Ask for [hidden].')
  })
  it('refuses empty and very long texts', async () => {
    await expect(answer(' ')).rejects.toThrow('Write an answer')
    await expect(answer('x'.repeat(1001))).rejects.toThrow('Write an answer')
    await answer('Yes')
    await expect(ask(' ')).rejects.toThrow('Write a question')
    await expect(ask('x'.repeat(501))).rejects.toThrow('Write a question')
  })
  it('stays between the carrier and the recruiter', async () => {
    const [{ id }] = await questions()
    await answer('Five winters')
    expect(JSON.stringify(await as(BLUE_MESA, () => carrier.getMatches(offer(3))))).not.toMatch(/winter/)
    await as(BLUE_MESA, () => carrier.readAnswers(ANDRE))
    expect(await asked()).toMatchObject([{ fresh: true }])
    await expect(as(HARBOR, () => carrier.askQuestion({ driverId: ANDRE, offerId: offer(4), question: 'Who?' }))).rejects.toThrow('no longer available')
    await expect(as(NORTHLINE, () => recruiter.answerQuestion({ id, answer: 'Me' }))).rejects.toThrow('recruiter workspace')
    await auth.login({ email: 'recruiter@test.example', password: 'password1' })
    setWorkspaceId((await auth.getMe())!.workspace!.id)
    await expect(recruiter.answerQuestion({ id, answer: 'Me' })).rejects.toThrow('no longer open')
  })
  it('ends with the interest of the carrier or the recruiter', async () => {
    await recruiter.rejectInterest({ driverId: ANDRE, carrierId: NORTHLINE })
    expect([await questions(), await listed()]).toEqual([[], 0])
    expect(await questions(LENA)).toHaveLength(1)
    await as(BLUE_MESA, () => carrier.answerMatch({ driverId: LENA, offerId: offer(3), state: 'passed' }))
    expect(await questions(LENA)).toEqual([])
  })
  it('pauses while the driver is submitted to a carrier', async () => {
    await recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(3) })
    expect([await questions(), await listed()]).toEqual([[], 0])
    await recruiter.endSubmission(ANDRE)
    expect(await questions()).toHaveLength(1)
  })
  it('survives a missed call, but not a driver who said no', async () => {
    await recruiter.recordMissedCall({ id: ANDRE, status: 'voicemail' })
    expect(await questions()).toHaveLength(1)
    expect(await listed()).toBe(0)
    await recruiter.openToWork(ANDRE)
    expect(await listed()).toBe(1)
    await recruiter.recordMissedCall({ id: ANDRE, status: 'not_interested' })
    await recruiter.openToWork(ANDRE)
    expect(await questions()).toEqual([])
    await edit(LENA, (d) => { d.consent = false })
    expect(await questions(LENA)).toEqual([])
  })
})

describe('calls and notes', () => {
  const NOTE = 'Asked about home time, 100% serious'
  const COLLEAGUE = { email: 'recruiter@test.example', password: 'password1' }
  const history = async (id: string) => (await recruiter.listCalls(id)).map(({ outcome, note }) => ({ outcome, note }))

  it('keeps missed calls and notes, the newest first', async () => {
    await recruiter.recordMissedCall({ id: DANA, status: 'voicemail', note: 'Mailbox almost full' })
    await recruiter.recordMissedCall({ id: DANA, status: 'no_answer' })
    await recruiter.addNote({ driverId: DANA, note: NOTE })
    expect(await history(DANA)).toEqual([{ outcome: null, note: NOTE }, { outcome: 'no_answer', note: '' }, { outcome: 'voicemail', note: 'Mailbox almost full' }])
    const [latest] = await recruiter.listCalls(DANA)
    expect(latest).toMatchObject({ author: 'Demo User', mine: true })
    expect(Math.abs(Date.now() - new Date(latest.at).getTime())).toBeLessThan(60_000)
  })
  it('refuses an empty note', async () => {
    await expect(recruiter.addNote({ driverId: DANA, note: '  ' })).rejects.toThrow('Write a note')
  })
  it('lets the author change a note, and never loses a missed call', async () => {
    await recruiter.addNote({ driverId: DANA, note: NOTE })
    const [note] = await recruiter.listCalls(DANA)
    await recruiter.editNote({ id: note.id, note: 'Corrected' })
    expect(await history(DANA)).toEqual([{ outcome: null, note: 'Corrected' }])
    await recruiter.editNote({ id: note.id, note: '' })
    expect(await history(DANA)).toEqual([])

    const [missed] = await recruiter.listCalls(LUIS)
    await recruiter.editNote({ id: missed.id, note: '' })
    expect(await history(LUIS)).toEqual([{ outcome: 'voicemail', note: '' }])
  })
  it('shows notes to colleagues, who cannot change them', async () => {
    const [note] = await recruiter.listCalls(ANDRE)
    await db.query(`insert into app.members select id, $1 from auth.users where email = $2`, [RECRUITER, COLLEAGUE.email])
    await auth.login(COLLEAGUE)
    setWorkspaceId(RECRUITER)
    expect((await recruiter.listCalls(ANDRE))[0]).toEqual({ ...note, mine: false })
    await expect(recruiter.editNote({ id: note.id, note: 'Changed' })).rejects.toThrow('Only the author')
  })
  it('hides notes from other recruiters', async () => {
    const [note] = await recruiter.listCalls(ANDRE)
    await auth.login(COLLEAGUE)
    setWorkspaceId((await auth.getMe())!.workspace!.id)
    await expect(recruiter.listCalls(ANDRE)).rejects.toThrow('not found')
    await expect(recruiter.addNote({ driverId: ANDRE, note: NOTE })).rejects.toThrow('not found')
    await expect(recruiter.editNote({ id: note.id, note: 'Changed' })).rejects.toThrow('deleted')
  })
  it('never sends notes to a carrier, not even after applying', async () => {
    await recruiter.addNote({ driverId: ANDRE, note: NOTE })
    await recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })
    await recruiter.addNote({ driverId: ANDRE, note: NOTE })
    setWorkspaceId(NORTHLINE)
    await expect(recruiter.listCalls(ANDRE)).rejects.toThrow('recruiter workspace')
    const seen = JSON.stringify([await carrier.listPipeline(), await carrier.getMatches(offer(1)), await carrier.getCarrierSummary(), await carrier.listLog()])
    expect(seen).toContain('Andre Brooks')
    expect(seen).not.toContain('100% serious')
  })
  it('deletes the history with the driver', async () => {
    await recruiter.deleteDriver(ANDRE)
    expect((await db.query('select count(*)::int as n from app.calls where driver_id = $1', [ANDRE])).rows[0].n).toBe(0)
  })
})

describe('administration', () => {
  const OTHER = { email: 'carrier@test.example', password: 'password1' }
  const company = async (id: string) => (await admin.listCompanies()).find((c) => c.id === id)!
  const people = async (id: string) => (await company(id)).people.map((p) => p.email)
  const newUser = (email: string, confirmed: boolean) => db.query(
    `insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data) values (gen_random_uuid(), 'authenticated', 'authenticated', $1, case when $2 then now() end, '{"name":"New","kind":"member","admin":true}')`, [email, confirmed])

  it('is closed to everybody else, whatever they claim at sign-up', async () => {
    expect((await auth.getMe())!.user.admin).toBe(true)
    await db.query(`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"admin":true}' where email = $1`, [OTHER.email])
    await newUser('claims@test.example', true)
    expect((await db.query('select count(*)::int as n from app.profiles where admin')).rows[0].n).toBe(1)
    await auth.login(OTHER)
    const me = (await auth.getMe())!
    expect(me.user.admin).toBe(false)
    const id = me.workspace!.id
    for (const attempt of [
      () => admin.listCompanies(), () => admin.approveCompany(id), () => admin.blockCompany({ id, reason: 'x' }),
      () => admin.addPerson({ id: RECRUITER, email: OTHER.email }), () => admin.removePerson({ id: RECRUITER, email: demo.email }),
    ]) await expect(attempt()).rejects.toThrow('Only an administrator')
    await db.query(`delete from auth.users where email = 'claims@test.example'`)
  })
  it('lists companies without anything about their drivers', async () => {
    const all = await admin.listCompanies()
    expect(all.filter((c) => c.id.startsWith('00000000')).map((c) => c.state).sort()).toEqual([...Array(7).fill('approved'), 'waiting', 'waiting'])
    expect(await company(RECRUITER)).toMatchObject({ kind: 'recruiter', people: [{ email: demo.email, name: 'Demo User' }, { name: 'Kim Park' }, { email: 'lee@roadway.example', name: null }] })
    expect(await company(NORTHLINE)).toMatchObject({ inHiring: 1 })
    expect(JSON.stringify(all)).not.toMatch(/tasha|andre|DRV-/i)
  })
  it('approves a carrier, which then appears for recruiters', async () => {
    const listed = async () => (await recruiter.listCarriers()).some((c) => c.carrier.id === LONE_PINE)
    expect(await listed()).toBe(false)
    await admin.approveCompany(LONE_PINE)
    expect(await listed()).toBe(true)
    expect(await company(LONE_PINE)).toMatchObject({ state: 'approved', reviewedAt: expect.any(String) })
    await expect(admin.approveCompany(RECRUITER)).rejects.toThrow('no longer exists')
  })
  it('blocks a carrier at once and sends its drivers back', async () => {
    await recruiter.moveSubmission({ driverId: TASHA, stage: 2 })
    await expect(admin.blockCompany({ id: NORTHLINE, reason: ' ' })).rejects.toThrow('Write a reason')
    await admin.blockCompany({ id: NORTHLINE, reason: 'Wrong MC number' })
    expect((await recruiter.getDriver(TASHA)).application!.application).toMatchObject({ declined: true, updatedBy: 'cdlhiring.ai', declineReason: expect.stringContaining('blocked') })
    await recruiter.endSubmission(TASHA)
    const andre = await recruiter.getDriver(ANDRE)
    expect(andre.alerted).not.toContain('Northline Freight')
    expect([...andre.interested, ...andre.dedicated].map((x) => x.carrier.id)).toEqual([BLUE_MESA])
    expect(andre.questions).toEqual([])
    await expect(recruiter.applyToOffer({ driverId: ANDRE, offerId: offer(1) })).rejects.toThrow('no longer open')
    setWorkspaceId(NORTHLINE)
    for (const attempt of [carrier.listPipeline, carrier.listOffers, () => carrier.getMatches(offer(1))]) await expect(attempt()).rejects.toThrow('not verified')
    expect((await auth.getMe())!.workspace).toMatchObject({ verified: false, blockReason: 'Wrong MC number' })
  })
  it('keeps a finished hire when the carrier is blocked', async () => {
    await admin.blockCompany({ id: HARBOR, reason: 'Fraud' })
    expect((await recruiter.listPlacements())[0]).toMatchObject({ driverId: MO, leftOn: null })
    expect((await recruiter.getDriver(MO)).application!.application.declined).toBe(false)
    setWorkspaceId(HARBOR)
    await expect(carrier.listPipeline()).rejects.toThrow('not verified')
  })
  it('lets a blocked carrier correct its numbers, but not approve itself', async () => {
    await expect(auth.resubmitCompany({ usdot: '1', mc: '2' })).rejects.toThrow('no longer be changed')
    setWorkspaceId(NORTHLINE)
    await expect(auth.resubmitCompany({ usdot: '1', mc: '2' })).rejects.toThrow('no longer be changed')
    await admin.blockCompany({ id: NORTHLINE, reason: 'Wrong MC number' })
    await expect(auth.resubmitCompany({ usdot: '1', mc: 'MC-2' })).rejects.toThrow('required')
    await auth.resubmitCompany({ usdot: '1', mc: '2' })
    expect(await company(NORTHLINE)).toMatchObject({ state: 'waiting', mc: '2', blockReason: 'Wrong MC number' })
    expect((await auth.getMe())!.workspace).toMatchObject({ verified: false, blockReason: null })
    await expect(carrier.listOffers()).rejects.toThrow('not verified')
    await admin.approveCompany(NORTHLINE)
    expect(await company(NORTHLINE)).toMatchObject({ state: 'approved', blockReason: '' })
    expect(await carrier.listOffers()).toHaveLength(2)
  })
  it('leaves the name of a carrier to administrators', async () => {
    const name = async () => (await auth.getMe())!.workspace!.name
    for (const id of [NORTHLINE, LONE_PINE]) {
      await admin.addPerson({ id, email: OTHER.email })
      await auth.login(OTHER)
      setWorkspaceId(id)
      const before = await name()
      await expect(auth.updateWorkspace({ name: 'Blue Mesa Carriers' })).rejects.toThrow('Only cdlhiring.ai')
      await expect(admin.renameCompany({ id, name: 'Blue Mesa Carriers' })).rejects.toThrow('Only an administrator')
      // The rest of the profile stays open, also for a page that still sends the old name.
      await auth.updateWorkspace({ name: before, base: 'Reno, NV' })
      expect((await auth.getMe())!.workspace).toMatchObject({ name: before, base: 'Reno, NV' })
      await auth.login(demo)
      await admin.removePerson({ id, email: OTHER.email })
    }
    setWorkspaceId(NORTHLINE)
    await admin.renameCompany({ id: NORTHLINE, name: ' Northline Freight Inc. ' })
    expect(await name()).toBe('Northline Freight Inc.')
    setWorkspaceId(RECRUITER)
    expect((await recruiter.listCarriers()).map((c) => c.carrier.name)).toContain('Northline Freight Inc.')
    await expect(admin.renameCompany({ id: NORTHLINE, name: ' ' })).rejects.toThrow('Enter a name')
    await expect(admin.renameCompany({ id: RECRUITER, name: 'X' })).rejects.toThrow('no longer exists')
    await auth.updateWorkspace({ name: 'Roadway Recruiting Co.' })
    expect(await name()).toBe('Roadway Recruiting Co.')
  })
  it('adds a colleague who has an account, and removes them again', async () => {
    expect(await admin.addPerson({ id: RECRUITER, email: ` ${OTHER.email.toUpperCase()} ` })).toBe(true)
    await auth.login(OTHER)
    setWorkspaceId(RECRUITER)
    expect((await auth.getMe())!.workspace!.id).toBe(RECRUITER)
    expect((await recruiter.listDrivers()).length).toBeGreaterThan(0)
    await auth.login(demo)
    await admin.removePerson({ id: RECRUITER, email: OTHER.email })
    await auth.login(OTHER)
    setWorkspaceId(RECRUITER)
    await expect(recruiter.listDrivers()).rejects.toThrow('not a member')
  })
  it('lets an invited colleague in only with a confirmed address', async () => {
    const email = 'invited@test.example'
    await expect(admin.addPerson({ id: RECRUITER, email: 'nonsense' })).rejects.toThrow('valid email')
    expect(await admin.addPerson({ id: RECRUITER, email: 'Invited@Test.example' })).toBe(false)
    expect(await admin.addPerson({ id: NORTHLINE, email })).toBe(false)
    expect(await people(RECRUITER)).toContain(email)

    const joined = async () => (await db.query('select m.workspace_id as id from app.members m join auth.users u on u.id = m.user_id where u.email = $1 order by 1', [email])).rows.map((r) => r.id)
    await newUser(email, false)
    expect(await joined()).toEqual([])
    expect(await admin.addPerson({ id: RECRUITER, email })).toBe(false)
    await db.query('update auth.users set email_confirmed_at = now() where email = $1', [email])
    expect(await joined()).toEqual([RECRUITER, NORTHLINE])
    expect((await company(RECRUITER)).people.filter((p) => p.email === email)).toEqual([{ email, name: 'New' }])
    // Nothing is left that could let them in again later.
    await admin.removePerson({ id: RECRUITER, email })
    await db.query('update auth.users set email_confirmed_at = now() where email = $1', [email])
    expect(await joined()).toEqual([NORTHLINE])
    await db.query('delete from auth.users where email = $1', [email])
  })
  it('can take an invitation back', async () => {
    await admin.removePerson({ id: RECRUITER, email: 'lee@roadway.example' })
    expect(await people(RECRUITER)).toEqual([demo.email, 'kim@roadway.example'])
  })
})

describe('leads and partners', () => {
  it('imports in order and skips duplicates and rows without a phone', async () => {
    const row = (name: string, phone: string) => ({ name, phone, email: '', home: '', extra: { Truck: 'Any' } })
    const result = await recruiter.importDrivers([row('One', '(713) 555-0101'), row('Copy', '+1 713 555 0101'), row('No phone', ''), row('Marcus again', '214-555-0142'), row('Two', '7135550199')])
    expect(result).toMatchObject({ added: 2, skipped: 3 })
    expect((await recruiter.listDrivers()).slice(0, 2).map((d) => d.people[0].name)).toEqual(['One', 'Two'])
  })
  it('deletes a driver with everything attached', async () => {
    await recruiter.deleteDriver(TASHA)
    setWorkspaceId(NORTHLINE)
    expect(await carrier.listPipeline()).toEqual([])
  })
  it('shows chat groups only after the carrier accepts', async () => {
    const harbor = async () => (await recruiter.listCarriers()).find((c) => c.carrier.id === HARBOR)!
    await recruiter.requestPartnership(HARBOR)
    expect(await harbor()).toMatchObject({ partnership: 'pending', carrier: { telegram: '' } })
    setWorkspaceId(HARBOR)
    await carrier.answerPartner({ recruiterId: RECRUITER, accept: true })
    setWorkspaceId(RECRUITER)
    expect(await harbor()).toMatchObject({ partnership: 'active', carrier: { telegram: expect.stringContaining('https://') } })
  })
  it('shows the lease offer a carrier publishes, and removes it again', async () => {
    const lease = async () => { setWorkspaceId(RECRUITER); return (await recruiter.listCarriers()).find((c) => c.carrier.id === NORTHLINE)!.carrier.lease }
    const save = (l: Parameters<typeof carrier.saveLease>[0]) => { setWorkspaceId(NORTHLINE); return carrier.saveLease(l) }
    expect(await lease()).toBeNull()
    await save({ weekly: 399.5, term: ' 24 months ', note: 'No down payment.' })
    expect(await lease()).toEqual({ weekly: 399.5, term: '24 months', note: 'No down payment.' })
    for (const weekly of [0, 10_001, NaN]) await expect(save({ weekly, term: '1 year', note: '' })).rejects.toThrow('weekly payment')
    await expect(save({ weekly: 400, term: ' ', note: '' })).rejects.toThrow('how long')
    await save(null)
    expect(await lease()).toBeNull()
    await expect(carrier.saveLease(null)).rejects.toThrow('carrier workspace')
  })
  it('creates an offer with usable defaults', async () => {
    setWorkspaceId(NORTHLINE)
    const id = await carrier.createOffer({ title: 'New', type: 'owner_solo' })
    const saved = (await carrier.listOffers()).find((o) => o.id === id)!
    expect(saved).toMatchObject({ title: 'New', type: 'owner_solo', payUnit: '% of gross', openings: 1 })
    await carrier.saveOffer(saved)
  })
})
