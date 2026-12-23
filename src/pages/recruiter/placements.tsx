import { FileCheck2 } from 'lucide-react'
import { Link } from 'react-router'
import { QueryView } from '@/components/query-view'
import { Card, DriverId, Empty } from '@/components/ui'
import { typeInfo } from '@/domain/driver'
import { Page } from '@/layout/app-layout'
import { formatDay } from '@/lib/date'
import { useSubmissions } from './queries'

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
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-line text-muted"><tr>{['Driver', 'Type', 'Carrier', 'Offer', 'Hired on'].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {hired.map((s) => (
                    <tr key={s.driver.id} className="relative hover:bg-canvas">
                      <td className="px-5 py-3.5"><Link to={`/drivers/${s.driver.id}`} className="font-semibold after:absolute after:inset-0">{s.driver.name}</Link><br /><DriverId>{s.driver.id}</DriverId></td>
                      <td className="px-5 py-3.5">{typeInfo(s.driver.type).label}</td>
                      <td className="px-5 py-3.5">{s.carrierName}</td>
                      <td className="px-5 py-3.5">{s.offerTitle}</td>
                      <td className="px-5 py-3.5">{formatDay(s.application.hiredOn!)}</td>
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
