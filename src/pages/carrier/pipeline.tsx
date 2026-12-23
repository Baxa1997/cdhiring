import { Kanban } from 'lucide-react'
import { declineDriver, movePipeline } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { HiringBoards, MoveHint } from '@/components/kanban'
import { PhoneLink } from '@/components/phone'
import { QueryView } from '@/components/query-view'
import { Button, Card, Confirm, Empty } from '@/components/ui'
import { driverIds } from '@/domain/driver'
import { Page } from '@/layout/app-layout'
import { formatDay } from '@/lib/date'
import { usePipeline } from './queries'

export function PipelinePage() {
  const pipeline = usePipeline()
  const move = useAction(movePipeline)
  const decline = useAction(declineDriver)
  return (
    <Page title="Hiring pipeline">
      <QueryView query={pipeline}>
        {(items) => !items.length ? (
          <Card><Empty icon={Kanban} title="No drivers in hiring">Drivers appear here with their contact details once the recruiter confirms your request.</Empty></Card>
        ) : (
          <>
            <p className="text-muted"><MoveHint /> The recruiter sees every change.</p>
            <HiringBoards
              onMove={(driverId, stage) => move.mutate({ driverId, stage })}
              items={items.map(({ application, driver, offerTitle, recruiterName, contacts }) => ({
                application, type: driver.type, id: driver.id,
                title: contacts?.map((c) => c.name).join(' & ') ?? driverIds(driver), subtitle: `${offerTitle} · ${recruiterName}`,
                body: contacts ? (
                  <div className="mt-1.5 space-y-1.5">
                    {contacts.map((c) => <p key={c.phone} className="break-words"><PhoneLink phone={c.phone} /><br />{c.email}</p>)}
                    {!application.hiredOn && <p className="text-[13px] text-muted">Contact until {formatDay(application.contactUntil)}</p>}
                  </div>
                ) : <p className="mt-1.5 text-muted">Contact access has ended.</p>,
                actions: !application.hiredOn && (
                  <Confirm
                    trigger={<Button size="sm" variant="ghost" className="ml-auto px-2">Decline</Button>} title="Decline this driver?" action="Decline" danger
                    description="You lose access to the contact details, and the recruiter is told." onConfirm={() => decline.mutate(driver.id)}
                  />
                ),
              }))}
            />
          </>
        )}
      </QueryView>
    </Page>
  )
}
