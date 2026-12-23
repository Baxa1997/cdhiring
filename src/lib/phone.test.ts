import { expect, it } from 'vitest'
import { dialLink } from './phone'

it.each([
  ['(214) 555-0142', 'tel:+12145550142'],
  ['2145550142', 'tel:+12145550142'],
  ['1-214-555-0142', 'tel:+12145550142'],
  ['+1 214.555.0142', 'tel:+12145550142'],
  ['+52 55 5555 0142', 'tel:+525555550142'],
  ['214-555-0142 ext. 12', 'tel:+12145550142,12'],
  ['214-555-0142 x7', 'tel:+12145550142,7'],
])('dials %s', (phone, link) => expect(dialLink(phone)).toBe(link))

it.each(['', '555-0142', 'ask the office', '214-555-0142 / 214-555-0199', '214-555-0142 (cell, after 5)'])('does not guess for "%s"', (phone) => {
  expect(dialLink(phone)).toBeNull()
})
