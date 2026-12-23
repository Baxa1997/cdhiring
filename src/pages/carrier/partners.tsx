import { Handshake } from 'lucide-react'
import { answerPartner } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { QueryView } from '@/components/query-view'
import { Button, Card, Confirm, Empty } from '@/components/ui'
import { Page } from '@/layout/app-layout'
import { usePartners } from './queries'

export function PartnersPage() {
  const partners = usePartners()
  const answer = useAction(answerPartner)
  return (
    <Page title="Recruiters">
      <p className="max-w-xl text-muted">A dedicated recruiter can submit fitting drivers to you directly.</p>
      <QueryView query={partners}>
        {(list) => (
          <Card>
            {!list.length && <Empty icon={Handshake} title="No dedicated recruiters">Requests from recruiters appear here.</Empty>}
            <ul className="divide-y divide-line">
              {list.map((p) => (
                <li key={p.recruiterId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <span><strong className="block font-semibold">{p.name}</strong><span className="text-sm text-muted">{p.state === 'active' ? 'Dedicated recruiter' : 'Asks to work with you'}</span></span>
                  {p.state === 'pending' ? (
                    <span className="flex gap-2">
                      <Button size="sm" variant="primary" disabled={answer.isPending} onClick={() => answer.mutate({ recruiterId: p.recruiterId, accept: true })}>Accept</Button>
                      <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate({ recruiterId: p.recruiterId, accept: false })}>Decline</Button>
                    </span>
                  ) : (
                    <Confirm
                      trigger={<Button size="sm">End</Button>} title={`Stop working with ${p.name}?`} action="End" danger
                      description="They can no longer submit drivers directly. Drivers already in your pipeline stay there." onConfirm={() => answer.mutate({ recruiterId: p.recruiterId, accept: false })}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </QueryView>
    </Page>
  )
}
