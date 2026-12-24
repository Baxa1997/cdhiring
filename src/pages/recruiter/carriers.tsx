import { ExternalLink, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import { requestPartnership, type DirectoryItem } from '@/api/recruiter'
import { PhoneLink } from '@/components/phone'
import { QueryView } from '@/components/query-view'
import { buttonClass } from '@/components/styles'
import { BackToList, Button, Card, Rows, Tag } from '@/components/ui'
import { formatLease, formatMonths, formatPay, typeInfo } from '@/domain/driver'
import type { Offer } from '@/domain/types'
import { Page } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/date'
import { useOpened } from '@/lib/navigation'
import { useCarriers } from './queries'

const PartnerTag = ({ state }: { state: DirectoryItem['partnership'] }) =>
  state && <Tag tone={state === 'active' ? 'green' : 'amber'}>{state === 'active' ? 'Dedicated' : 'Request sent'}</Tag>

export function CarriersPage() {
  const carriers = useCarriers()
  const opened = useOpened('id')
  return (
    <Page title="Carriers">
      <QueryView query={carriers}>
        {(all) => {
          const rank = { active: 0, pending: 1, none: 2 }
          const list = [...all].sort((a, b) => rank[a.partnership ?? 'none'] - rank[b.partnership ?? 'none'] || a.carrier.name.localeCompare(b.carrier.name))
          const chosen = list.find((c) => c.carrier.id === opened.id)
          const selected = chosen ?? list[0]
          return (
            <div className="grid items-start gap-5 @3xl:grid-cols-[320px_minmax(0,1fr)]">
              <nav aria-label="Carriers" className={cn('rounded-2xl border border-line bg-panel p-2', chosen && '@max-3xl:hidden')}>
                {list.map((c) => (
                  <button
                    key={c.carrier.id} type="button" aria-current={c === selected ? 'true' : undefined}
                    onClick={() => opened.open(c.carrier.id)}
                    className={cn('flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left', c === selected ? '@3xl:bg-active' : 'hover:bg-hover')}
                  >
                    <span className="min-w-0"><span className="block truncate font-medium">{c.carrier.name}</span><span className="block text-sm text-muted">{c.offers.length} open offer{c.offers.length === 1 ? '' : 's'}{c.carrier.lease && ', lease'}</span></span>
                    <PartnerTag state={c.partnership} />
                  </button>
                ))}
              </nav>
              {selected && (
                <div className={cn('space-y-4 @3xl:space-y-5', !chosen && '@max-3xl:hidden')}>
                  <BackToList onClick={opened.close}>All carriers</BackToList>
                  <CarrierDetail item={selected} />
                </div>
              )}
            </div>
          )
        }}
      </QueryView>
    </Page>
  )
}

function CarrierDetail({ item: { carrier: c, offers, partnership } }: { item: DirectoryItem }) {
  const ask = useAction(requestPartnership, () => toast.success(`Request sent to ${c.name}.`))
  const outside = buttonClass('outline', 'sm')
  return (
    <>
      <Card
        title={c.name}
        action={partnership ? <PartnerTag state={partnership} /> : <Button size="sm" variant="primary" busy={ask.isPending} onClick={() => ask.mutate(c.id)}>Request dedicated service</Button>}
      >
        {!partnership && <p className="-mt-2 mb-4 text-sm text-muted">Once the carrier accepts, you can submit fitting drivers directly, without waiting for them to ask.</p>}
        {c.base && <p className="mb-4 flex items-center gap-2 text-muted"><MapPin className="size-4" aria-hidden />{c.base}</p>}
        <Rows wide rows={[
          { label: 'USDOT', value: c.usdot }, { label: 'MC number', value: c.mc },
          { label: 'Contact person', value: [c.contact.name, c.contact.role].filter(Boolean).join(', ') },
          { label: 'Phone', value: <PhoneLink phone={c.contact.phone} /> }, { label: 'Email', value: c.contact.email },
        ]} />
        <div className="mt-5 flex flex-wrap gap-2">
          <a className={outside} href="https://safer.fmcsa.dot.gov/CompanySnapshot.aspx" target="_blank" rel="noreferrer">Check in FMCSA<ExternalLink className="size-3.5" aria-hidden /></a>
          {partnership === 'active' && c.telegram && <a className={outside} href={c.telegram} target="_blank" rel="noreferrer">Telegram group</a>}
          {partnership === 'active' && c.whatsapp && <a className={outside} href={c.whatsapp} target="_blank" rel="noreferrer">WhatsApp group</a>}
        </div>
      </Card>
      {c.lease && (
        <Card title="Lease offer" action={<Tag>Owner operators</Tag>}>
          <p className="font-medium">{formatLease(c.lease)}</p>
          {c.lease.note && <p className="mt-1 break-words whitespace-pre-line text-muted">{c.lease.note}</p>}
        </Card>
      )}
      {offers.length > 0 && <div className="grid items-start gap-5 @6xl:grid-cols-2">{offers.map((o) => <OfferCard key={o.id} offer={o} />)}</div>}
      {!offers.length && <Card><p className="text-muted">This carrier has no open offers right now.</p></Card>}
    </>
  )
}

const OfferCard = ({ offer: o }: { offer: Offer }) => (
  <Card title={o.title} action={<Tag>{o.openings} open</Tag>}>
    <Rows rows={[
      { label: 'Driver type', value: typeInfo(o.type).label },
      { label: 'Loads', value: o.loads.join(', ') || 'Any' },
      { label: 'Pay', value: `Up to ${formatPay(o.pay, o.payUnit)}` },
      { label: 'Weekly miles', value: `Up to ${o.miles.toLocaleString('en-US')}` },
      { label: 'Requirements', value: `CDL ${o.classes.join(', ')}, ${formatMonths(o.minExpMonths)}, age ${o.minAge}+` },
      { label: 'SAP accepted', value: o.sap.join(', ') || 'Any' },
      { label: 'States', value: o.homeStates.join(', ') || 'Any' },
      { label: 'Needed by', value: o.neededBy ? formatDay(o.neededBy) : 'Any time' },
    ]} />
  </Card>
)
