import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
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
const [RECRUITER, NORTHLINE, BLUE_MESA, HARBOR] = [0, 1, 2, 3].map(ws)
const [MARCUS, DANA, ANDRE, VICTOR, MARIA, LUIS, TASHA] = ['9001', '9002', '9004', '9006', '9007', '9009', '9011'].map((n) => `DRV-${n}`)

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
  await db.query('begin; truncate app.calls, app.drivers, app.offers, app.interests, app.applications, app.partnerships, app.access_log; delete from app.workspaces where id::text like \'00000000-0000-4000-9000-%\'')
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
    await auth.updateWorkspace({ name: 'Renamed', verified: true } as auth.WorkspacePatch)
    expect((await auth.getMe())!.workspace).toMatchObject({ name: 'Renamed', verified: false })
    await expect(carrier.listOffers()).rejects.toThrow('not verified')
  })
  it('refuses unsafe links in a company profile', async () => {
    setWorkspaceId(NORTHLINE)
    await expect(auth.updateWorkspace({ name: 'X', telegram: 'javascript:alert(1)' })).rejects.toThrow()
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
    expect(JSON.stringify(await carrier.getMatches(offer(1)))).not.toMatch(/andre|brooks|555|@/i)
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
    setWorkspaceId(NORTHLINE)
    await carrier.movePipeline({ driverId: TASHA, stage: 4 })
    expect(await openings()).toBe(3)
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
    await carrier.declineDriver(TASHA)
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
  it('creates an offer with usable defaults', async () => {
    setWorkspaceId(NORTHLINE)
    const id = await carrier.createOffer({ title: 'New', type: 'owner_solo' })
    const saved = (await carrier.listOffers()).find((o) => o.id === id)!
    expect(saved).toMatchObject({ title: 'New', type: 'owner_solo', payUnit: '% of gross', openings: 1 })
    await carrier.saveOffer(saved)
  })
})
