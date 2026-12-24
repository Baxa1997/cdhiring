import { Building2, ExternalLink, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { approveCompany, blockCompany, renameCompany, type Company } from '@/api/admin'
import { useAction } from '@/api/hooks'
import { PhoneLink } from '@/components/phone'
import { QueryView } from '@/components/query-view'
import { SearchBox } from '@/components/search-box'
import { buttonClass } from '@/components/styles'
import { BackToList, Button, Card, Confirm, Empty, Field, Input, Modal, Rows, Tabs, Tag, Textarea } from '@/components/ui'
import { Page, Toolbar } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { formatTime } from '@/lib/date'
import { useOpened } from '@/lib/navigation'
import { People } from './people'
import { useCompanies } from './queries'

const TABS = [
  { id: 'waiting', label: 'Waiting', empty: 'Nobody is waiting', has: (c: Company) => c.state === 'waiting' },
  { id: 'carriers', label: 'Carriers', empty: 'No carriers yet', has: (c: Company) => c.kind === 'carrier' && c.state !== 'waiting' },
  { id: 'recruiters', label: 'Recruiters', empty: 'No recruiters yet', has: (c: Company) => c.kind === 'recruiter' },
] as const

const StateTag = ({ company: { state } }: { company: Company }) =>
  state === 'approved' ? null : <Tag tone={state === 'waiting' ? 'amber' : 'red'}>{state === 'waiting' ? 'Waiting' : 'Blocked'}</Tag>

/** `standalone` is for an administrator without a company of their own: no sidebar. */
export function AdminPage({ standalone }: { standalone?: boolean }) {
  const companies = useCompanies()
  const opened = useOpened('id')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  return (
    <Page title="Admin" back={standalone ? () => void navigate('/') : undefined}>
      <QueryView query={companies}>
        {(all) => {
          const tab = TABS.find((t) => t.id === params.get('tab')) ?? TABS[0]
          const inTab = all.filter(tab.has)
          const text = q.trim().toLowerCase()
          const list = inTab.filter((c) => [c.name, c.usdot, c.mc, c.contact.name, c.contact.email, ...c.people.map((p) => p.email)].some((v) => v.toLowerCase().includes(text)))
          const chosen = list.find((c) => c.id === opened.id)
          const selected = chosen ?? list[0]
          return (
            <>
              <Toolbar>
                <Tabs label="Companies" value={tab.id} onChange={(id) => setParams({ tab: id }, { replace: true })} items={TABS.map((t) => ({ id: t.id, label: t.label, count: all.filter(t.has).length }))} />
                <SearchBox label="Search companies" placeholder="Name, number or email" value={q} onChange={setQ} />
              </Toolbar>
              {selected ? (
                <div className="grid items-start gap-5 @3xl:grid-cols-[320px_minmax(0,1fr)]">
                  <nav aria-label="Companies" className={cn('rounded-2xl border border-line bg-panel p-2', chosen && '@max-3xl:hidden')}>
                    {list.map((c) => (
                      <button
                        key={c.id} type="button" aria-current={c === selected ? 'true' : undefined} onClick={() => opened.open(c.id)}
                        className={cn('flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left', c === selected ? '@3xl:bg-active' : 'hover:bg-hover')}
                      >
                        <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block text-sm text-muted">{c.state === 'waiting' ? `Since ${formatTime(c.createdAt)}` : c.kind === 'carrier' ? `USDOT ${c.usdot}` : c.contact.email}</span></span>
                        {tab.id !== 'waiting' && <StateTag company={c} />}
                      </button>
                    ))}
                  </nav>
                  <div className={cn('space-y-4 @3xl:space-y-5', !chosen && '@max-3xl:hidden')}>
                    <BackToList onClick={opened.close}>All companies</BackToList>
                    <CompanyCard key={selected.id} company={selected} others={all.filter((c) => c.kind === 'carrier' && c.id !== selected.id)} />
                    <People key={`p${selected.id}`} company={selected} />
                  </div>
                </div>
              ) : <Card><Empty icon={Building2} title={inTab.length ? 'No company matches that search' : tab.empty}>{!inTab.length && tab.id === 'waiting' && 'New carriers appear here after they sign up.'}</Empty></Card>}
            </>
          )
        }}
      </QueryView>
    </Page>
  )
}

function CompanyCard({ company: c, others }: { company: Company; others: Company[] }) {
  const approve = useAction(approveCompany, () => toast.success(`${c.name} is approved and can start now.`))
  const carrier = c.kind === 'carrier'
  // A second company with the same numbers is a common trick to pose as a known carrier.
  const same = carrier ? others.flatMap((o) => {
    const shared = [Number(o.usdot) === Number(c.usdot) && 'USDOT', Number(o.mc) === Number(c.mc) && 'MC'].filter(Boolean)
    return shared.length ? [`${o.name} (${o.state}) has the same ${shared.join(' and ')} number.`] : []
  }) : []
  return (
    <Card title={c.name} action={carrier && <span className="flex items-center gap-2"><StateTag company={c} /><RenameButton company={c} /></span>}>
      {same.map((text) => <p key={text} className="mb-4 flex gap-2.5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{text}</p>)}
      {c.blockReason && <p className={cn('mb-4 rounded-xl p-3 text-sm break-words whitespace-pre-line', c.state === 'blocked' ? 'bg-red-50 text-red-900' : 'bg-amber-50 text-amber-900')}>{c.state === 'blocked' ? c.blockReason : `Blocked before: ${c.blockReason}`}</p>}
      <Rows wide rows={[
        ...(carrier ? [{ label: 'USDOT', value: c.usdot }, { label: 'MC number', value: c.mc }] : []),
        ...(c.base ? [{ label: 'Based in', value: c.base }] : []),
        { label: 'Contact person', value: [c.contact.name, c.contact.role].filter(Boolean).join(', ') || '—' },
        ...(c.contact.phone ? [{ label: 'Phone', value: <PhoneLink phone={c.contact.phone} /> }] : []),
        { label: 'Email', value: c.contact.email || '—' },
        { label: 'Signed up', value: formatTime(c.createdAt) },
        ...(c.reviewedAt ? [{ label: c.state === 'approved' ? 'Approved' : 'Last checked', value: formatTime(c.reviewedAt) }] : []),
      ]} />
      {carrier && (
        <div className="mt-5 flex flex-wrap gap-2">
          <a className={cn(buttonClass('outline'), 'max-sm:w-full')} target="_blank" rel="noreferrer" href={`https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string=${c.usdot}`}>Check in FMCSA<ExternalLink className="size-4" aria-hidden /></a>
          {c.state !== 'approved' && (
            <Confirm
              trigger={<Button variant="primary" className="max-sm:flex-1" busy={approve.isPending}>Approve</Button>} title={`Approve ${c.name}?`} action="Approve"
              description="Compare the company name and MC number with FMCSA first, and call the phone number listed there. After this, the carrier sees matching drivers without their names, and recruiters see the carrier."
              onConfirm={() => approve.mutate(c.id)}
            />
          )}
          {c.state !== 'blocked' && <BlockButton company={c} />}
        </div>
      )}
    </Card>
  )
}

function RenameButton({ company: c }: { company: Company }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(c.name)
  const rename = useAction(renameCompany, () => { setOpen(false); toast.success('Name changed.') })
  const changed = name.trim() !== '' && name.trim() !== c.name
  return (
    <>
      <Button size="sm" onClick={() => { setName(c.name); setOpen(true) }}>Rename</Button>
      <Modal open={open} onOpenChange={setOpen} title={`Rename ${c.name}`} description="Use the name on the FMCSA record. The carrier and its recruiters see the new name at once.">
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); rename.mutate({ id: c.id, name: name.trim() }) }}>
          <Field label="Company name"><Input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!changed} busy={rename.isPending}>Save name</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

function BlockButton({ company: c }: { company: Company }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const block = useAction(blockCompany, () => { setOpen(false); toast.success(`${c.name} is blocked.`) })
  const drivers = c.inHiring ? ` ${c.inHiring} driver${c.inHiring > 1 ? 's' : ''} in hiring ${c.inHiring > 1 ? 'go' : 'goes'} back to the recruiter.` : ''
  return (
    <>
      <Button variant="danger" className="max-sm:flex-1" onClick={() => setOpen(true)}>Block</Button>
      <Modal
        open={open} onOpenChange={setOpen} title={`Block ${c.name}?`}
        description={c.state === 'approved'
          ? `The carrier loses access at once.${drivers} Its contact requests, questions and dedicated recruiters are removed, also if you approve it again later.`
          : 'The carrier stays without access. It can correct its numbers and ask for a new check.'}
      >
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); block.mutate({ id: c.id, reason: reason.trim() }) }}>
          <Field label="Reason" hint="The carrier sees this."><Textarea className="min-h-18" maxLength={500} placeholder="e.g. The MC number belongs to another company." value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={!reason.trim()} busy={block.isPending}>Block carrier</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
