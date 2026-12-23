import { Search } from 'lucide-react'
import { Link } from 'react-router'
import type { DriverListItem } from '@/api/recruiter'
import { DriverId, Input, Tag } from '@/components/ui'
import { driverIds, followUp, formatMonths, months, progress, typeInfo } from '@/domain/driver'
import { isoDay } from '@/lib/date'

export const SearchBox = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <div className="relative w-full sm:w-72">
    <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
    <Input type="search" aria-label="Search drivers" placeholder="Name, phone or driver ID" className="bg-panel pl-10" value={value} onChange={(e) => onChange(e.target.value)} />
  </div>
)

function NextStep({ d }: { d: DriverListItem }) {
  const follow = followUp(d, isoDay())
  if (follow === 'due') return <Tag tone="amber">Call today</Tag>
  if (follow === 'tomorrow') return <Tag>Call tomorrow</Tag>
  if (follow === 'exhausted') return <Tag tone="red">No answer twice</Tag>
  if (d.status === 'open') return d.interested ? <Tag tone="pink">{d.interested} interested</Tag> : <Tag>Waiting for carriers</Tag>
  const { missing, total } = progress(d)
  if (!missing.length) return <Tag tone="green">Profile complete</Tag>
  return <Tag>{d.type ? `${total - missing.length} of ${total} filled` : 'Needs a call'}</Tag>
}

export function DriverTable({ drivers }: { drivers: DriverListItem[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="border-b border-line text-muted">
          <tr>{['Driver', 'Contact', 'Type', 'State', 'Experience', 'Status'].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {drivers.map((d) => (
            <tr key={d.id} className="relative transition-colors hover:bg-canvas">
              <td className="px-5 py-3.5">
                {/* The link covers the whole row. */}
                <Link to={`/drivers/${d.id}`} className="font-semibold after:absolute after:inset-0">{d.people.map((p) => p.name || 'Unnamed driver').join(' & ')}</Link>
                <br /><DriverId>{driverIds(d)}</DriverId>
              </td>
              <td className="px-5 py-3.5">{d.people[0].phone || '—'}<br /><span className="text-muted">{d.people[0].email || 'No email'}</span></td>
              <td className="px-5 py-3.5">{d.type ? typeInfo(d.type).label : <span className="text-muted">Not chosen</span>}</td>
              <td className="px-5 py-3.5">{d.people.map((p) => p.home || '—').join(' / ')}</td>
              <td className="px-5 py-3.5">{d.people[0].expYears === null ? <span className="text-muted">—</span> : d.people.map((p) => formatMonths(months(p))).join(' / ')}</td>
              <td className="px-5 py-3.5"><NextStep d={d} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
