import { Lock, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { answerMatch, logProfileView, type Match } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { ChecksTable } from '@/components/checks-table'
import { QueryView } from '@/components/query-view'
import { Button, Card, DriverId, Empty, Rows, Tabs, Tag } from '@/components/ui'
import { driverIds, publicRows, typeInfo } from '@/domain/driver'
import { CHECK_LABEL, isHiring, matchLine } from '@/domain/matching'
import type { Offer } from '@/domain/types'
import { Page, Toolbar } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { useMatches, useOffers } from './queries'

export function MatchesPage() {
  const offers = useOffers()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  return (
    <Page title="Matches">
      <QueryView query={offers}>
        {(all) => {
          const offer = all.find((o) => o.id === params.get('offer')) ?? all[0]
          if (!offer) return <Card><Empty icon={Sparkles} title="No offers yet"><Button className="mt-3" variant="primary" onClick={() => void navigate('/')}>Create an offer</Button></Empty></Card>
          return (
            <>
              <Toolbar><Tabs label="Offer" value={offer.id} onChange={(id) => setParams({ offer: id }, { replace: true })} items={all.map((o) => ({ id: o.id, label: o.title }))} /></Toolbar>
              <OfferMatches key={offer.id} offer={offer} />
            </>
          )
        }}
      </QueryView>
    </Page>
  )
}

function OfferMatches({ offer }: { offer: Offer }) {
  const query = useMatches(offer.id)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const select = (driverId: string) => {
    setSelectedId(driverId)
    // A failed log entry must not block the page.
    logProfileView({ driverId, offerId: offer.id }).catch(() => {})
  }
  if (!isHiring(offer)) return <Card><Empty icon={Sparkles} title="This offer is not hiring">Turn it on and set the number of openings in Offers to receive matches.</Empty></Card>
  return (
    <QueryView query={query}>
      {({ matches, screened, blocked }) => {
        const selected = matches.find((m) => m.driver.id === selectedId)
        return (
          <div className="grid items-start gap-5 @4xl:grid-cols-[340px_minmax(0,1fr)]">
            <div className="space-y-5">
              <div className="rounded-2xl border border-line bg-panel p-2">
                <p className="px-3 py-2 text-sm text-muted">{matches.length} of {screened} available drivers match.</p>
                <ul>
                  {matches.map((m) => (
                    <li key={m.driver.id}>
                      <button type="button" aria-pressed={m === selected} onClick={() => select(m.driver.id)} className={cn('w-full rounded-xl px-3 py-3 text-left', m === selected ? 'bg-active' : 'hover:bg-hover')}>
                        <span className="flex items-center justify-between gap-2"><DriverId>{driverIds(m.driver)}</DriverId><span className="text-sm font-semibold">{m.evaluation.score}% fit</span></span>
                        <span className="mt-1 block text-sm">{matchLine(m.driver)}</span>
                        {m.requested && <Tag tone="amber" className="mt-2">Contact requested</Tag>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              {blocked.length > 0 && (
                <Card title="Why others were screened out">
                  <p className="-mt-3 mb-4 text-sm text-muted">Counts only. Those profiles stay hidden.</p>
                  <Rows rows={blocked.map((b) => ({ label: b.key === 'preferences' ? 'Too few preferences met' : CHECK_LABEL[b.key], value: b.count }))} />
                </Card>
              )}
            </div>
            {selected
              ? <MatchDetail match={selected} offer={offer} />
              : <Card><Empty icon={Sparkles} title={matches.length ? 'Choose a driver' : 'No match yet'}>{matches.length ? 'See how the profile compares with your requirements.' : 'New drivers appear here as soon as they fit. Changing a must-have to preferred widens the search.'}</Empty></Card>}
          </div>
        )
      }}
    </QueryView>
  )
}

function MatchDetail({ match: m, offer }: { match: Match; offer: Offer }) {
  const answer = useAction(answerMatch, (_, { state }) => toast.success(state === 'interested' ? 'Request sent to the recruiter.' : 'Removed from your matches.'))
  const missed = m.evaluation.checks.filter((c) => !c.pass).map((c) => CHECK_LABEL[c.key].toLowerCase())
  return (
    <div className="grid items-start gap-5 @7xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card title={typeInfo(m.driver.type!).label} action={<Tag tone="green">{m.evaluation.score}% fit</Tag>}>
        <p className="mb-4">Meets every must-have.{missed.length ? ` Check before you call: ${missed.join(', ')}.` : ' Meets every preference too.'}</p>
        <ChecksTable evaluation={m.evaluation} driver={m.driver} offer={offer} />
      </Card>
      <div className="space-y-5">
        <Card title="Contact">
          <p className="-mt-2 mb-4 flex items-center gap-2 text-muted"><Lock className="size-4 shrink-0" aria-hidden />{m.requested ? 'Waiting for the recruiter to confirm with the driver.' : 'Name, phone and email are locked until the driver agrees.'}</p>
          <div className="flex flex-wrap gap-2">
            {!m.requested && <Button variant="primary" busy={answer.isPending} onClick={() => answer.mutate({ driverId: m.driver.id, offerId: offer.id, state: 'interested' })}>Request contact</Button>}
            <Button disabled={answer.isPending} onClick={() => answer.mutate({ driverId: m.driver.id, offerId: offer.id, state: 'passed' })}>Not a fit</Button>
          </div>
        </Card>
        <Card title="Anonymous profile"><Rows rows={publicRows(m.driver)} /></Card>
      </div>
    </div>
  )
}
