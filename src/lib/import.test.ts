import { expect, it } from 'vitest'
import { parseText } from './import'

it('reads tab-separated cells pasted from a sheet', () => {
  expect(parseText('Driver name\tPhone\tState\tTruck wanted\nPat Lee\t(713) 555-0101\ttx\tReefer')).toEqual([
    { name: 'Pat Lee', phone: '(713) 555-0101', email: '', home: 'TX', extra: { 'Truck wanted': 'Reefer' } },
  ])
})
it('keeps a state it cannot use as a code', () => {
  expect(parseText('Name,Mobile,Home state\nPat,1,Texas')[0]).toMatchObject({ home: '', extra: { 'Home state': 'Texas' } })
})
it('explains what is missing', () => {
  expect(() => parseText('Name,City\nPat,Dallas')).toThrow('phone column')
  expect(() => parseText('')).toThrow('header row')
})
