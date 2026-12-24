import { ChevronRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { QueryView } from '@/components/query-view'
import { Card, Stats, Tag } from '@/components/ui'
import { isHiring } from '@/domain/matching'
import { Page } from '@/layout/app-layout'
import { NewOffer } from './new-offer'
import { useSummary } from './queries'

export function CarrierHome() {
  const summary = useSummary()
  const navigate = useNavigate()
  const firstRun = summary.data?.offers.length === 0
  return (
    <Page title="Home" narrow={firstRun}>
      <QueryView query={summary}>
        {(s) => firstRun ? (
          <Card title="Tell us who you are hiring">
            <p className="-mt-3 mb-5 text-muted">Matching starts from an offer. You set the requirements in the next step.</p>
            <NewOffer onCreated={(id) => void navigate(`/offers?offer=${id}`)} />
          </Card>
        ) : (
          <>
            <Stats items={[
              { label: 'New matches', value: s.newMatches }, { label: 'Contact requested', value: s.requested },
              { label: 'In hiring', value: s.inPipeline }, { label: 'Hired', value: s.hired },
            ]} />
            <Card title="Offers" action={<Link to="/offers" className="-my-3 py-3 text-sm font-semibold underline-offset-4 hover:underline">Edit offers</Link>}>
              <ul className="-mx-2">
                {s.offers.map(({ offer, total, fresh, answers }) => (
                  <li key={offer.id}>
                    <Link to={`/matches?offer=${offer.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-hover">
                      <span className="min-w-0 flex-1"><strong className="block font-semibold">{offer.title}</strong><span className="block text-sm text-muted">{isHiring(offer) ? `${offer.openings} open, ${total} matching driver${total === 1 ? '' : 's'}` : 'Not hiring'}</span></span>
                      {answers > 0 && <Tag tone="green">{answers} answer{answers > 1 ? 's' : ''}</Tag>}
                      {fresh > 0 && <Tag tone="pink">{fresh} new</Tag>}
                      <ChevronRight className="size-4 text-muted" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </QueryView>
    </Page>
  )
}
