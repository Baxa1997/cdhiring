import { describe, expect, it } from 'vitest'
import { newOffer, seed } from '@/mocks/seed'
import { followUp, progress, publicRows, scrub } from './driver'
import { evaluate, isMatch } from './matching'

const drivers = seed().drivers
const byName = (name: string) => structuredClone(drivers.find((d) => d.people[0].name === name)!)

describe('evaluate', () => {
  const offer = newOffer('o', 'c', 'Test', 'company_solo')

  it('gives a full score when everything fits', () => {
    expect(evaluate(byName('Andre Brooks'), offer)).toMatchObject({ eligible: true, score: 100 })
  })
  it('blocks a driver who misses one must-have', () => {
    const d = byName('Andre Brooks')
    d.people[0].sap = 'Step 6'
    expect(evaluate(d, offer).eligible).toBe(false)
    expect(isMatch(d, offer)).toBe(false)
  })
  it('only lowers the score for a missed preference', () => {
    const d = byName('Andre Brooks')
    d.profile.pay = 0.9
    const e = evaluate(d, offer)
    expect(e.eligible).toBe(true)
    expect(e.score).toBeLessThan(100)
  })
  it('does not compare pay across units', () => {
    const d = byName('Andre Brooks')
    d.profile.payUnit = '% of gross'
    expect(evaluate(d, offer).checks.find((c) => c.label === 'Pay')?.pass).toBe(false)
  })
  it('needs both team drivers to qualify', () => {
    const team = newOffer('o', 'c', 'Team', 'company_team')
    const d = byName('Maria Lopez')
    expect(evaluate(d, team).eligible).toBe(true)
    d.people[1].expYears = 1
    expect(evaluate(d, team).eligible).toBe(false)
  })
  it('skips ignored requirements', () => {
    const d = byName('Andre Brooks')
    d.people[0].sap = 'Step 6'
    expect(evaluate(d, { ...offer, levels: { ...offer.levels, sap: 'off' } }).eligible).toBe(true)
  })
  it('hides drivers from paused or full offers', () => {
    expect(isMatch(byName('Andre Brooks'), { ...offer, active: false })).toBe(false)
    expect(isMatch(byName('Andre Brooks'), { ...offer, openings: 0 })).toBe(false)
  })
})

describe('driver rules', () => {
  it('asks for both drivers of a team', () => {
    const d = byName('Maria Lopez')
    d.people[1].phone = ''
    expect(progress(d).missing).toEqual(['Phone number #2'])
  })
  it('keeps contact details out of the public profile', () => {
    const d = byName('Victor Hayes')
    d.profile.laneNotes = 'Ask for Victor at (615) 555-0190 or victor@example.com, I-40 lanes'
    const text = JSON.stringify(publicRows(d))
    expect(text).not.toMatch(/victor|hayes|555|@/i)
    expect(text).toContain('I-40 lanes')
  })
  it('does not hide words that only contain a name', () => {
    expect(scrub('Dandy with Dan', [{ ...byName('Dana Ortiz').people[0], name: 'Dan' }])).toBe('Dandy with [hidden]')
  })
  it('allows one follow-up on a later day', () => {
    const missed = { status: 'voicemail', missedCalls: 1, lastMissedOn: '2026-01-05' } as const
    expect(followUp(missed, '2026-01-05')).toBe('tomorrow')
    expect(followUp(missed, '2026-01-06')).toBe('due')
    expect(followUp({ ...missed, missedCalls: 2 }, '2026-01-06')).toBe('exhausted')
  })
})
