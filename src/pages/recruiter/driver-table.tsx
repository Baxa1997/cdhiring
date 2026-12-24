import { Search } from 'lucide-react'
import { Link } from 'react-router'
import type { DriverListItem } from '@/api/recruiter'
import { PhoneLink } from '@/components/phone'
import { DriverId, Input, Tag } from '@/components/ui'
import { driverIds, followUp, formatMonths, months, progress, typeInfo } from '@/domain/driver'
import { cn } from '@/lib/cn'
import { isoDay } from '@/lib/date'

export const SearchBox = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <div className="relative w-full sm:w-72">
    <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
    <Input type="search" enterKeyHint="search" autoComplete="off" aria-label="Search drivers" placeholder="Name, phone or driver ID" className="bg-panel pl-10" value={value} onChange={(e) => onChange(e.target.value)} />
  </div>
)

function NextStep({ d }: { d: DriverListItem }) {
  const follow = followUp(d, isoDay())
  if (follow === 'due') return <Tag tone="amber">Call today</Tag>
  if (follow === 'tomorrow') return <Tag>Call tomorrow</Tag>
  if (follow === 'exhausted') return <Tag tone="red">No answer twice</Tag>
  if (d.status === 'open') return d.interested || d.questions ? (
    <span className="flex flex-wrap justify-end gap-1.5 @4xl:flex-col @4xl:items-start">
      {d.interested > 0 && <Tag tone="pink">{d.interested} interested</Tag>}
      {d.questions > 0 && <Tag tone="amber">{d.questions} question{d.questions > 1 ? 's' : ''}</Tag>}
    </span>
  ) : <Tag>Waiting for carriers</Tag>
  const { missing, total } = progress(d)
  if (!missing.length) return <Tag tone="green">Profile complete</Tag>
  return <Tag>{d.type ? `${total - missing.length} of ${total} filled` : 'Needs a call'}</Tag>
}

const cell = '@4xl:px-5 @4xl:py-3.5'

/** A table where there is room, otherwise one block per driver. */
export function DriverTable({ drivers }: { drivers: DriverListItem[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
      <table className="block w-full text-left text-sm @4xl:table">
        <thead className="hidden border-b border-line text-muted @4xl:table-header-group">
          <tr>{['Driver', 'Contact', 'Type', 'State', 'Experience', 'Status'].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="block divide-y divide-line @4xl:table-row-group">
          {drivers.map((d) => (
            <tr key={d.id} className="relative flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3.5 transition-colors hover:bg-canvas @4xl:table-row">
              <td className={cn('min-w-0 flex-1 basis-1/2', cell)}>
                {/* The link covers the whole row. */}
                <Link to={`/drivers/${d.id}`} className="font-semibold after:absolute after:inset-0">{d.people.map((p) => p.name || 'Unnamed driver').join(' & ')}</Link>
                <br /><DriverId>{driverIds(d)}</DriverId>
              </td>
              <td className={cn('order-2 w-full @4xl:w-auto', cell)}>
                <span className="mr-3 inline-block @4xl:mr-0 @4xl:block"><PhoneLink phone={d.people[0].phone} /></span><span className="wrap-anywhere text-muted">{d.people[0].email || 'No email'}</span>
              </td>
              <td className={cn('order-3', cell)}>{d.type ? typeInfo(d.type).label : <span className="text-muted">No type yet</span>}</td>
              <td className={cn('order-4', cell, d.people.every((p) => !p.home) && '@max-4xl:hidden')}>{d.people.map((p) => p.home || '—').join(' / ')}</td>
              <td className={cn('order-5', cell, d.people[0].expYears === null && '@max-4xl:hidden')}>{d.people[0].expYears === null ? <span className="text-muted">—</span> : d.people.map((p) => formatMonths(months(p))).join(' / ')}</td>
              <td className={cn('order-1', cell)}><NextStep d={d} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
