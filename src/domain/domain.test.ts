import { describe, expect, it } from 'vitest'
import { emptyPerson, emptyProfile, followUp, progress } from './driver'

describe('progress', () => {
  it('needs a driver type first', () => {
    expect(progress({ type: null, people: [emptyPerson()], profile: emptyProfile() }).missing).toEqual(['Driver type'])
  })
  it('asks for both drivers of a team', () => {
    const person = { name: 'A', phone: '1', email: 'a@b.c', expYears: 0, expMonths: null, home: 'TX', cdlState: 'TX', mvr: 'Yes', sap: 'No', psp: 'Yes', age: 30 }
    const { missing } = progress({ type: 'company_team', people: [person, { ...person, phone: '' }], profile: emptyProfile() })
    expect(missing).toContain('Phone number #2')
    expect(missing).not.toContain('Phone number #1')
    expect(missing).not.toContain('Truck year')
  })
})

describe('followUp', () => {
  it('allows one follow-up on a later day', () => {
    const missed = { status: 'voicemail', missedCalls: 1, lastMissedOn: '2026-01-05' } as const
    expect(followUp(missed, '2026-01-05')).toBe('tomorrow')
    expect(followUp(missed, '2026-01-06')).toBe('due')
    expect(followUp({ ...missed, missedCalls: 2 }, '2026-01-06')).toBe('exhausted')
  })
})
