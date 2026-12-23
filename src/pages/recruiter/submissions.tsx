import { Kanban } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAction } from '@/api/hooks'
import { endSubmission, moveSubmission } from '@/api/recruiter'
import { HiringBoards } from '@/components/kanban'
import { QueryView } from '@/components/query-view'
import { Button, Card, Empty } from '@/components/ui'
import { Page } from '@/layout/app-layout'
import { SearchBox } from './driver-table'
import { useSubmissions } from './queries'
import { matchesSearch } from './search'

export function SubmissionsPage() {
  const submissions = useSubmissions()
  const [q, setQ] = useState('')
  const move = useAction(moveSubmission)
  const end = useAction(endSubmission)
  return (
    <Page title="Submissions">
      <QueryView query={submissions}>
        {(all) => {
          const declined = all.filter((s) => s.application.declined)
          const active = all.filter((s) => !s.application.declined)
          const list = active.filter((s) => matchesSearch(s.driver, q))
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-muted">Drag a card or use its arrows. The carrier works on the same board.</p>
                <SearchBox value={q} onChange={setQ} />
              </div>
              {declined.length > 0 && (
                <Card title="Declined by the carrier">
                  <ul className="divide-y divide-line">
                    {declined.map((s) => (
                      <li key={s.driver.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <span><strong className="font-semibold">{s.driver.name}</strong> <span className="text-muted">{s.carrierName}, {s.offerTitle}</span></span>
                        <Button size="sm" disabled={end.isPending} onClick={() => end.mutate(s.driver.id)}>Return to open to work</Button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              <HiringBoards
                onMove={(driverId, stage) => move.mutate({ driverId, stage })}
                items={list.map((s) => ({
                  application: s.application, type: s.driver.type, id: s.driver.id, title: s.driver.name, subtitle: `${s.carrierName} · ${s.offerTitle}`,
                  body: <p className="mt-1">{s.driver.phone}</p>,
                  actions: <Link to={`/drivers/${s.driver.id}`} className="ml-auto px-1.5 py-1 font-semibold underline-offset-4 hover:underline">Open</Link>,
                }))}
              />
              {!list.length && <Card><Empty icon={Kanban} title={active.length ? 'Nobody matches that search' : 'No submitted drivers'}>{!active.length && 'Drivers appear here after you apply to a carrier for them.'}</Empty></Card>}
            </>
          )
        }}
      </QueryView>
    </Page>
  )
}
