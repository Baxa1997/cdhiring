import { Kanban } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAction } from '@/api/hooks'
import { endSubmission, moveSubmission } from '@/api/recruiter'
import { HiringBoards, MoveHint } from '@/components/kanban'
import { PhoneLink } from '@/components/phone'
import { QueryView } from '@/components/query-view'
import { Button, Card, Empty, Tag } from '@/components/ui'
import { contactAccess } from '@/domain/driver'
import type { Application } from '@/domain/types'
import { Page, Toolbar } from '@/layout/app-layout'
import { formatDay } from '@/lib/date'
import { SearchBox } from './driver-table'
import { useSubmissions } from './queries'
import { matchesSearch } from './search'

function ContactNote({ application: a }: { application: Application }) {
  const access = contactAccess(a)
  if (access !== 'soon' && access !== 'ended') return null
  return <Tag tone="amber" className="mt-2">{access === 'ended' ? 'Contact access ended' : `Contact until ${formatDay(a.contactUntil)}`}</Tag>
}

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
              <Toolbar>
                <p className="text-muted"><MoveHint /> The carrier works on the same board.</p>
                <SearchBox value={q} onChange={setQ} />
              </Toolbar>
              {declined.length > 0 && (
                <Card title="Declined by the carrier">
                  <ul className="divide-y divide-line">
                    {declined.map((s) => (
                      <li key={s.driver.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0 basis-60 grow">
                          <p><Link to={`/drivers/${s.driver.id}`} className="font-semibold underline-offset-4 hover:underline">{s.driver.name}</Link> <span className="text-muted">{s.carrierName}, {s.offerTitle}</span></p>
                          {s.application.declineReason && <p className="mt-0.5 text-sm break-words whitespace-pre-line">{s.application.declineReason}</p>}
                        </div>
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
                  body: <><p className="mt-1"><PhoneLink phone={s.driver.phone} /></p><ContactNote application={s.application} /></>,
                  actions: <Link to={`/drivers/${s.driver.id}`} className="ml-auto inline-flex min-h-9 items-center px-2 font-semibold pointer-coarse:min-h-11 underline-offset-4 hover:underline">Open</Link>,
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
