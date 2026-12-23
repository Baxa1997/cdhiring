import { FileCheck2 } from 'lucide-react'
import { Link } from 'react-router'
import { QueryView } from '@/components/query-view'
import { Card, DriverId, Empty } from '@/components/ui'
import { typeInfo } from '@/domain/driver'
import { Page } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/date'
import { useSubmissions } from './queries'

const cell = '@4xl:px-5 @4xl:py-3.5'

export function PlacementsPage() {
  const submissions = useSubmissions()
  return (
    <Page title="Placements">
      <QueryView query={submissions}>
        {(all) => {
          const hired = all.filter((s) => s.application.hiredOn).sort((a, b) => b.application.hiredOn!.localeCompare(a.application.hiredOn!))
          if (!hired.length) return <Card><Empty icon={FileCheck2} title="No placements yet">Drivers who reach the last hiring stage are listed here.</Empty></Card>
          return (
            <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
              <table className="block w-full text-left text-sm @4xl:table">
                <thead className="hidden border-b border-line text-muted @4xl:table-header-group"><tr>{['Driver', 'Type', 'Carrier', 'Offer', 'Hired on'].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody className="block divide-y divide-line @4xl:table-row-group">
                  {hired.map((s) => (
                    <tr key={s.driver.id} className="relative flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3.5 hover:bg-canvas @4xl:table-row">
                      <td className={cn('min-w-0 flex-1 basis-1/2', cell)}><Link to={`/drivers/${s.driver.id}`} className="font-semibold after:absolute after:inset-0">{s.driver.name}</Link><br /><DriverId>{s.driver.id}</DriverId></td>
                      <td className={cn('order-4 text-muted @4xl:text-ink', cell)}>{typeInfo(s.driver.type).label}</td>
                      <td className={cn('order-2 w-full @4xl:w-auto', cell)}>{s.carrierName}</td>
                      <td className={cn('order-3', cell)}>{s.offerTitle}</td>
                      <td className={cn('order-1', cell)}>{formatDay(s.application.hiredOn!)}</td>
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
