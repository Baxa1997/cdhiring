import { Megaphone } from 'lucide-react'
import { useState } from 'react'
import { QueryView } from '@/components/query-view'
import { Card, Empty } from '@/components/ui'
import { Page } from '@/layout/app-layout'
import { DriverTable, SearchBox } from './driver-table'
import { useDrivers } from './queries'
import { searchDrivers } from './search'

export function OpenToWorkPage() {
  const drivers = useDrivers()
  const [q, setQ] = useState('')
  return (
    <Page title="Open to work">
      <QueryView query={drivers}>
        {(all) => {
          const open = all.filter((d) => d.status === 'open').sort((a, b) => b.interested - a.interested)
          const list = searchDrivers(open, q)
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-muted">Carriers with a 90% fit or better see these profiles without names or contact details.</p>
                <SearchBox value={q} onChange={setQ} />
              </div>
              {list.length
                ? <DriverTable drivers={list} />
                : <Card><Empty icon={Megaphone} title={open.length ? 'Nobody matches that search' : 'Nobody is open to work'}>{!open.length && 'Complete a driver profile and choose Open to work.'}</Empty></Card>}
            </>
          )
        }}
      </QueryView>
    </Page>
  )
}
