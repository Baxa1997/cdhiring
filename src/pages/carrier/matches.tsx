import { Lock, Sparkles } from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { answerMatch, logProfileView, type Match } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { ChecksTable } from '@/components/checks-table'
import { QueryView } from '@/components/query-view'
import { BackToList, Button, Card, DriverId, Empty, Rows, Tabs, Tag } from '@/components/ui'
import { driverIds, publicRows, typeInfo } from '@/domain/driver'
import { CHECK_LABEL, isHiring, matchLine } from '@/domain/matching'
import type { Offer } from '@/domain/types'
import { Page, Toolbar } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { useOpened } from '@/lib/navigation'
import { useMatches, useOffers } from './queries'
import { AskButton, MatchQuestions } from './questions'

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
  const opened = useOpened('driver')
  if (!isHiring(offer)) return <Card><Empty icon={Sparkles} title="This offer is not hiring">Turn it on and set the number of openings in Offers to receive matches.</Empty></Card>
  return (
    <QueryView query={query}>
      {({ matches, screened, blocked }) => {
        const selected = matches.find((m) => m.driver.id === opened.id)
        return (
          <div className="grid items-start gap-5 @3xl:grid-cols-[320px_minmax(0,1fr)] @5xl:grid-cols-[340px_minmax(0,1fr)]">
            <div className={cn('space-y-5', selected && '@max-3xl:hidden')}>
              <div className="rounded-2xl border border-line bg-panel p-2">
                <p className="px-3 py-2 text-sm text-muted">{matches.length} of {screened} available drivers match.</p>
                <ul>
                  {matches.map((m) => (
                    <li key={m.driver.id}>
                      <button type="button" aria-pressed={m === selected} onClick={() => opened.open(m.driver.id)} className={cn('w-full rounded-xl px-3 py-3 text-left', m === selected ? 'bg-active' : 'hover:bg-hover')}>
                        <span className="flex items-center justify-between gap-2"><DriverId>{driverIds(m.driver)}</DriverId><span className="text-sm font-semibold">{m.evaluation.score}% fit</span></span>
                        <span className="mt-1 block text-sm">{matchLine(m.driver)}</span>
                        <span className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
                          {m.requested && <Tag tone="amber">Contact requested</Tag>}
                          {m.questions.some((q) => q.fresh) ? <Tag tone="green">New answer</Tag> : m.questions.some((q) => !q.answer) && <Tag>Question sent</Tag>}
                        </span>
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
              ? <MatchDetail key={selected.driver.id} match={selected} offer={offer} onBack={opened.close} />
              : <Card className={cn(matches.length && '@max-3xl:hidden')}><Empty icon={Sparkles} title={matches.length ? 'Choose a driver' : 'No match yet'}>{matches.length ? 'See how the profile compares with your requirements.' : 'New drivers appear here as soon as they fit. Changing a must-have to preferred widens the search.'}</Empty></Card>}
          </div>
        )
      }}
    </QueryView>
  )
}

function MatchDetail({ match: m, offer, onBack }: { match: Match; offer: Offer; onBack: () => void }) {
  useEffect(() => {
    // A failed log entry must not block the page.
    logProfileView({ driverId: m.driver.id, offerId: offer.id }).catch(() => {})
  }, [m.driver.id, offer.id])
  const answer = useAction(answerMatch, (_, { state }) => toast.success(state === 'interested' ? 'Request sent to the recruiter.' : 'Removed from your matches.'))
  const missed = m.evaluation.checks.filter((c) => !c.pass).map((c) => CHECK_LABEL[c.key].toLowerCase())
  return (
    <div className="grid items-start gap-4 @3xl:gap-5 @7xl:grid-cols-[minmax(0,1fr)_380px] @7xl:grid-rows-[auto_auto_1fr]">
      <div className="flex items-center justify-between gap-3 @3xl:hidden"><BackToList onClick={onBack}>All matches</BackToList><DriverId>{driverIds(m.driver)}</DriverId></div>
      <Card className="@7xl:row-span-3" title={typeInfo(m.driver.type!).label} action={<Tag tone="green">{m.evaluation.score}% fit</Tag>}>
        <p className="mb-4">Meets every must-have.{missed.length ? ` Check before you call: ${missed.join(', ')}.` : ' Meets every preference too.'}</p>
        <ChecksTable evaluation={m.evaluation} driver={m.driver} offer={offer} />
      </Card>
      {/* The answer comes before the long comparison where everything is in one column. */}
      <Card title="Contact" className="@max-7xl:row-start-1 @max-3xl:row-start-2">
        <p className="-mt-2 mb-4 flex items-center gap-2 text-muted"><Lock className="size-4 shrink-0" aria-hidden />{m.requested ? 'Waiting for the recruiter to confirm with the driver.' : 'Name, phone and email are locked until the driver agrees.'}</p>
        <div className="flex flex-wrap gap-2">
          {!m.requested && <Button variant="primary" className="grow @7xl:grow-0" busy={answer.isPending} onClick={() => answer.mutate({ driverId: m.driver.id, offerId: offer.id, state: 'interested' })}>Request contact</Button>}
          {m.questions.every((q) => q.answer) && <AskButton className="grow @7xl:grow-0" driverId={m.driver.id} offerId={offer.id} />}
          <Button className="grow @7xl:grow-0" disabled={answer.isPending} onClick={() => answer.mutate({ driverId: m.driver.id, offerId: offer.id, state: 'passed' })}>Not a fit</Button>
        </div>
      </Card>
      {m.questions.length > 0 && <MatchQuestions driverId={m.driver.id} list={m.questions} className="@max-7xl:row-start-2 @max-3xl:row-start-3" />}
      <Card title="Anonymous profile"><Rows rows={publicRows(m.driver)} /></Card>
    </div>
  )
}
