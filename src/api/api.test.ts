import { beforeEach, describe, expect, it } from 'vitest'
import { readDb, writeDb } from '@/mocks/db'
import { DEMO_EMAIL, DEMO_PASSWORD } from '@/mocks/seed'
import * as auth from './auth'
import * as carrier from './carrier'
import * as recruiter from './recruiter'

const idOf = (name: string) => readDb().drivers.find((d) => d.people[0].name === name)!.id

beforeEach(async () => {
  await auth.resetDemoData()
  await auth.login({ email: DEMO_EMAIL, password: DEMO_PASSWORD })
})

describe('access', () => {
  it('rejects a wrong password', async () => {
    await expect(auth.login({ email: DEMO_EMAIL, password: 'nope' })).rejects.toThrow('incorrect')
  })
  it('never returns the password', async () => {
    expect(JSON.stringify(await auth.getMe())).not.toContain(DEMO_PASSWORD)
  })
  it('keeps recruiter data from carriers', async () => {
    await auth.switchWorkspace('ws-northline')
    await expect(recruiter.listDrivers()).rejects.toThrow('recruiter workspace')
  })
  it('shows an unverified carrier nothing', async () => {
    await auth.signup({ kind: 'carrier', name: 'A', company: 'New Co', email: 'a@example.com', password: 'x', usdot: '1', mc: '1' })
    await expect(carrier.listOffers()).rejects.toThrow('not verified')
  })
})

describe('from open to work to hired', () => {
  it('keeps the match anonymous until the recruiter applies', async () => {
    await auth.switchWorkspace('ws-northline')
    const { matches } = await carrier.getMatches('of-1')
    expect(matches.map((m) => m.driverId)).toContain(idOf('Andre Brooks'))
    expect(JSON.stringify(matches)).not.toMatch(/Andre|Brooks|555|example\.com/)

    await auth.switchWorkspace('ws-recruiter')
    await recruiter.applyToOffer({ driverId: idOf('Andre Brooks'), offerId: 'of-1' })

    await auth.switchWorkspace('ws-northline')
    const item = (await carrier.listPipeline()).find((p) => p.driver.id === idOf('Andre Brooks'))
    expect(item?.contacts?.[0].name).toBe('Andre Brooks')

    // The other interested carrier loses the match.
    await auth.switchWorkspace('ws-bluemesa')
    expect((await carrier.getMatches('of-3')).matches.map((m) => m.driverId)).not.toContain(idOf('Andre Brooks'))
  })
  it('needs consent and a complete profile', async () => {
    await expect(recruiter.openToWork(idOf('Marcus Hill'))).rejects.toThrow('agree')
    await expect(recruiter.openToWork(idOf('Dana Ortiz'))).rejects.toThrow('every field')
  })
  it('refuses a carrier that neither asked nor is dedicated', async () => {
    await expect(recruiter.applyToOffer({ driverId: idOf('Maria Lopez'), offerId: 'of-4' })).rejects.toThrow('did not ask')
  })
  it('does not offer a dedicated carrier whose freight the driver cannot haul', async () => {
    const driverId = idOf('Andre Brooks')
    expect((await recruiter.getDriver(driverId)).dedicated.map((x) => x.carrier.name)).toEqual(['Northline Freight'])
    await expect(recruiter.applyToOffer({ driverId, offerId: 'of-7' })).rejects.toThrow('did not ask')
  })
  it('fills an opening when hired and frees it when moved back', async () => {
    const openings = () => readDb().offers.find((o) => o.id === 'of-1')!.openings
    const driverId = idOf('Tasha Green')
    await recruiter.moveSubmission({ driverId, stage: 5 })
    expect(openings()).toBe(2)
    await recruiter.moveSubmission({ driverId, stage: 4 })
    expect(openings()).toBe(3)
  })
  it('locks contacts again after the access period', async () => {
    writeDb((db) => { db.applications.find((a) => a.offerId === 'of-1')!.contactUntil = '2020-01-01' })
    await auth.switchWorkspace('ws-northline')
    expect((await carrier.listPipeline())[0].contacts).toBeNull()
  })
  it('returns a declined driver to open to work, hidden from that carrier', async () => {
    const driverId = idOf('Tasha Green')
    await auth.switchWorkspace('ws-northline')
    await carrier.declineDriver(driverId)
    await auth.switchWorkspace('ws-recruiter')
    await recruiter.endSubmission(driverId)
    expect((await recruiter.getDriver(driverId)).driver.status).toBe('open')
    await auth.switchWorkspace('ws-northline')
    expect((await carrier.getMatches('of-1')).matches.map((m) => m.driverId)).not.toContain(driverId)
  })
  it('removes a profile from carriers when consent is withdrawn', async () => {
    const { driver } = await recruiter.getDriver(idOf('Andre Brooks'))
    await recruiter.updateDriver({ id: driver.id, patch: { ...driver, consent: false } })
    await auth.switchWorkspace('ws-northline')
    expect((await carrier.getMatches('of-1')).matches.map((m) => m.driverId)).not.toContain(driver.id)
  })
})

describe('import', () => {
  it('skips duplicates and rows without a phone', async () => {
    const row = (name: string, phone: string) => ({ name, phone, email: '', home: '', extra: {} })
    const result = await recruiter.importDrivers([row('New One', '(713) 555-0101'), row('Copy', '+1 713 555 0101'), row('No phone', ''), row('Marcus again', '214-555-0142')])
    expect(result).toEqual({ added: 1, skipped: 3 })
  })
})
