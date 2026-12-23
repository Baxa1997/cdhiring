import type { DriverListItem } from '@/api/recruiter'
import { digits, driverIds } from '@/domain/driver'

export function matchesSearch(d: { name: string; phone: string; id: string }, query: string) {
  const q = query.trim().toLowerCase()
  const number = digits(q)
  return !q || d.name.toLowerCase().includes(q) || d.id.toLowerCase().includes(q) || (number.length > 2 && digits(d.phone).includes(number))
}
export const searchDrivers = (list: DriverListItem[], q: string) =>
  list.filter((d) => d.people.some((p) => matchesSearch({ name: p.name, phone: p.phone, id: driverIds(d) }, q)))
