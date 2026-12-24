import { FileCheck2 } from 'lucide-react'
import { Link } from 'react-router'
import { QueryView } from '@/components/query-view'
import { Card, DriverId, Empty } from '@/components/ui'
import { typeInfo } from '@/domain/driver'
import { Page } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/date'
import { usePlacements } from './queries'

const cell = '@4xl:px-5 @4xl:py-3.5'

export function PlacementsPage() {
  const placements = usePlacements()
  return (
    <Page title="Placements">
      <QueryView query={placements}>
        {(list) => {
          if (!list.length) return <Card><Empty icon={FileCheck2} title="No placements yet">Drivers who reach the last hiring stage are listed here.</Empty></Card>
          return (
            <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
              <table className="block w-full text-left text-sm @4xl:table">
                <thead className="hidden border-b border-line text-muted @4xl:table-header-group"><tr>{['Driver', 'Type', 'Carrier', 'Offer', 'Hired on', 'Left on'].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody className="block divide-y divide-line @4xl:table-row-group">
                  {list.map((p) => (
                    <tr key={p.id} className={cn('relative flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3.5 @4xl:table-row', p.hasProfile && 'hover:bg-canvas')}>
                      <td className={cn('min-w-0 flex-1 basis-1/2', cell)}>
                        {p.hasProfile ? <Link to={`/drivers/${p.driverId}`} className="font-semibold after:absolute after:inset-0">{p.driverName}</Link> : <span className="font-semibold">{p.driverName}</span>}
                        <br /><DriverId>{p.driverId}</DriverId>{!p.hasProfile && <span className="text-[13px] text-muted"> · Profile deleted</span>}
                      </td>
                      <td className={cn('order-4 text-muted @4xl:text-ink', cell)}>{typeInfo(p.type).label}</td>
                      <td className={cn('order-2 w-full @4xl:w-auto', cell)}>{p.carrierName}</td>
                      <td className={cn('order-3', cell)}>{p.offerTitle}</td>
                      <td className={cn('order-1 whitespace-nowrap', cell)}>{formatDay(p.hiredOn)}</td>
                      <td className={cn('order-5 w-full whitespace-nowrap text-muted @4xl:w-auto @4xl:text-ink', !p.leftOn && '@max-4xl:hidden', cell)}><span className="@4xl:hidden">Left on </span>{p.leftOn ? formatDay(p.leftOn) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }}
      </QueryView>
    </Page>
  )
}
