import { BookUser, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { saveOffer } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { QueryView } from '@/components/query-view'
import { Button, Card, Checks, Choice, Empty, Field, Input, Modal, Select, Tabs } from '@/components/ui'
import { typeInfo } from '@/domain/driver'
import { isHiring } from '@/domain/matching'
import {
  CDL_CLASSES, DRIVER_TYPES, ENDORSEMENTS, LEVELS, LOADS, PAY_UNITS, ROUTES, SAP_STATUSES,
  type Level, type Offer, type PayUnit, type RequirementKey,
} from '@/domain/types'
import { ActionBar, Page, Toolbar } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { useMe } from '@/layout/session'
import { LeaseForm } from './lease'
import { NewOffer } from './new-offer'
import { useOffers } from './queries'

const LEASE = 'lease'

export function OffersPage() {
  const { workspace } = useMe()
  const offers = useOffers()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const select = (id: string) => setParams({ offer: id }, { replace: true })
  return (
    <Page title="Offers" actions={<Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />New offer</Button>}>
      <QueryView query={offers}>
        {(all) => {
          const lease = params.get('offer') === LEASE
          const offer = all.find((o) => o.id === params.get('offer')) ?? all[0]
          return (
            <>
              <Toolbar><Tabs label="Offer" value={lease ? LEASE : offer?.id ?? ''} onChange={select} items={[...all.map((o) => ({ id: o.id, label: isHiring(o) ? o.title : `${o.title} (not hiring)` })), { id: LEASE, label: 'Lease offer' }]} /></Toolbar>
              {lease ? workspace.kind === 'carrier' && <LeaseForm key={workspace.id} lease={workspace.lease} />
                : offer ? <Editor key={offer.id} saved={offer} />
                  : <Card><Empty icon={BookUser} title="No offers yet">Create one to start receiving matches.</Empty></Card>}
            </>
          )
        }}
      </QueryView>
      <Modal open={adding} onOpenChange={setAdding} title="New offer" description="Usual requirements are filled in for you. Adjust them after creating it.">
        <NewOffer onCreated={(id) => { setAdding(false); select(id) }} />
      </Modal>
    </Page>
  )
}

const YES_NO = [{ id: 'Yes', label: 'Required' }, { id: 'No', label: 'Not required' }] as const

function Editor({ saved }: { saved: Offer }) {
  const [draft, setDraft] = useState<Offer | null>(null)
  const o = draft ?? saved
  const set = (patch: Partial<Offer>) => setDraft({ ...o, ...patch })
  const save = useAction(saveOffer, () => { setDraft(null); toast.success('Offer saved.') })

  const row = (key: RequirementKey, label: string, control: ReactNode) => (
    <div key={key} className="grid grid-cols-[minmax(0,1fr)_8.75rem] items-center gap-3 py-4 first:pt-0 last:pb-0 @3xl:grid-cols-[180px_minmax(0,1fr)_150px]">
      <p className="font-medium">{label}</p>
      <div className="order-last col-span-2 @3xl:order-none @3xl:col-span-1">{control}</div>
      <Select aria-label={`${label}, importance`} value={o.levels[key]} onChange={(e) => set({ levels: { ...o.levels, [key]: e.target.value as Level } })}>
        {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </Select>
    </div>
  )
  const number = (key: 'minExpMonths' | 'minAge' | 'miles' | 'otr' | 'minTruckYear' | 'pay', label: string) => (
    <Input type="number" min={0} step="any" className="max-w-44" aria-label={label} value={o[key]} onFocus={(e) => e.target.select()} onChange={(e) => set({ [key]: Math.max(0, Number(e.target.value)) })} />
  )

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 @5xl:grid-cols-[400px_minmax(0,1fr)]">
        <Card title="Offer" className="@5xl:sticky @5xl:top-5">
          <div className="space-y-5">
            <Field label="Title"><Input value={o.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
              <div><p className="mb-1.5 text-sm font-medium">Status</p><Choice label="Status" value={o.active ? 'on' : 'off'} onChange={(v) => set({ active: v === 'on' })} options={[{ id: 'on', label: 'Hiring' }, { id: 'off', label: 'Paused' }]} /></div>
              <Field label="Openings"><Input type="number" min={0} value={o.openings} onChange={(e) => set({ openings: Math.max(0, Math.floor(Number(e.target.value))) })} /></Field>
            </div>
            <div><p className="mb-1.5 text-sm font-medium">Driver type</p><Choice grid label="Driver type" options={DRIVER_TYPES} value={o.type} onChange={(type) => set({ type })} /></div>
            <div><p className="mb-1.5 text-sm font-medium">CDL classes accepted</p><Checks label="CDL classes accepted" options={CDL_CLASSES} value={o.classes} onChange={(classes) => set({ classes })} /></div>
          </div>
        </Card>
        <Card title="Requirements">
          <p className="-mt-3 mb-5 text-sm text-muted">A driver who misses a must-have is never shown. Preferred ones change the fit.</p>
          <div className="divide-y divide-line">
            {row('loads', 'Loads', <Checks label="Loads" options={LOADS} value={o.loads} onChange={(loads) => set({ loads })} />)}
            {row('exp', 'Experience, months', number('minExpMonths', 'Minimum experience in months'))}
            {row('age', 'Minimum age', number('minAge', 'Minimum age'))}
            {row('cdl', 'CDL states', <States label="CDL states" value={o.cdlStates} onChange={(cdlStates) => set({ cdlStates })} />)}
            {row('home', 'Home states', <States label="Home states" value={o.homeStates} onChange={(homeStates) => set({ homeStates })} />)}
            {row('mvr', 'MVR', <Choice label="MVR" options={YES_NO} value={o.mvr} onChange={(mvr) => set({ mvr })} />)}
            {row('sap', 'SAP accepted', <Checks label="SAP accepted" options={SAP_STATUSES} value={o.sap} onChange={(sap) => set({ sap })} />)}
            {row('psp', 'PSP', <Choice label="PSP" options={YES_NO} value={o.psp} onChange={(psp) => set({ psp })} />)}
            {row('endorsements', 'Endorsements', <Checks label="Endorsements" options={ENDORSEMENTS} value={o.endorsements} onChange={(endorsements) => set({ endorsements })} />)}
            {row('pay', 'Pay, up to', (
              <div className="flex flex-wrap gap-2">
                {number('pay', 'Pay, up to')}
                <Select className="w-40" aria-label="Pay unit" value={o.payUnit} onChange={(e) => set({ payUnit: e.target.value as PayUnit })}>{PAY_UNITS.map((u) => <option key={u}>{u}</option>)}</Select>
              </div>
            ))}
            {row('miles', 'Weekly miles, up to', number('miles', 'Weekly miles, up to'))}
            {row('otr', 'OTR weeks, at least', number('otr', 'OTR weeks, at least'))}
            {row('ready', 'Needed by', <Input type="date" className="max-w-44" aria-label="Needed by" value={o.neededBy} onChange={(e) => set({ neededBy: e.target.value })} />)}
            {row('routes', 'Routes', <Checks label="Routes" options={ROUTES} value={o.routes} onChange={(routes) => set({ routes })} />)}
            {typeInfo(o.type).owner && row('truck', 'Truck year, from', number('minTruckYear', 'Truck year, from'))}
            {typeInfo(o.type).owner && row('plate', 'Own plate', <Choice label="Own plate" options={YES_NO} value={o.plate} onChange={(plate) => set({ plate })} />)}
          </div>
        </Card>
      </div>
      <ActionBar className={cn(!draft && 'max-lg:hidden')}>
        {draft && <Button variant="ghost" onClick={() => setDraft(null)}>Discard</Button>}
        <Button variant="primary" disabled={!draft} busy={save.isPending} onClick={() => save.mutate(o)}>{draft ? 'Save offer' : 'Saved'}</Button>
      </ActionBar>
    </div>
  )
}

/** Free typing of two-letter codes. The list updates as soon as codes are complete. */
function States({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <Input
      aria-label={label} placeholder="Blank for any, or TX, OK" value={text ?? value.join(', ')} onBlur={() => setText(null)}
      onChange={(e) => {
        const next = e.target.value.toUpperCase()
        setText(next)
        onChange([...new Set(next.split(/[^A-Z]+/).filter((s) => s.length === 2))])
      }}
    />
  )
}
