import { ClipboardList, Plus, Upload } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAction } from '@/api/hooks'
import { createDriver } from '@/api/recruiter'
import { QueryView } from '@/components/query-view'
import { Button, Card, Empty, Field, Input, Modal } from '@/components/ui'
import type { DriverStatus } from '@/domain/types'
import { Page } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { DriverTable, SearchBox } from './driver-table'
import { ImportLeads } from './import-leads'
import { useDrivers } from './queries'
import { searchDrivers } from './search'

const TABS: { id: DriverStatus; label: string; empty: string }[] = [
  { id: 'new', label: 'New', empty: 'Import a sheet or add a driver to start calling.' },
  { id: 'voicemail', label: 'Voicemail left', empty: 'Drivers you left a voicemail for appear here, with a follow-up the next day.' },
  { id: 'no_answer', label: 'No answer', empty: 'Drivers who did not pick up appear here, with a follow-up the next day.' },
  { id: 'not_interested', label: 'Not interested', empty: 'Drivers who said no appear here.' },
]

export function LeadsPage() {
  const drivers = useDrivers()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState<'import' | 'add' | null>(null)
  const tab = TABS.find((t) => t.id === params.get('tab')) ?? TABS[0]
  const close = () => setDialog(null)

  return (
    <Page
      title="Leads"
      actions={
        <>
          <Button size="sm" onClick={() => setDialog('import')}><Upload className="size-4" aria-hidden />Import</Button>
          <Button size="sm" variant="primary" onClick={() => setDialog('add')}><Plus className="size-4" aria-hidden />Add driver</Button>
        </>
      }
    >
      <QueryView query={drivers}>
        {(all) => {
          const inTab = all.filter((d) => d.status === tab.id)
          const list = searchDrivers(inTab, q)
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <nav aria-label="Lead status" className="flex flex-wrap gap-1">
                  {TABS.map((t) => (
                    <button
                      key={t.id} type="button" aria-current={t.id === tab.id ? 'page' : undefined}
                      onClick={() => setParams({ tab: t.id }, { replace: true })}
                      className={cn('h-10 rounded-xl px-3.5 text-sm font-medium', t.id === tab.id ? 'bg-active' : 'text-muted hover:bg-hover')}
                    >
                      {t.label} <span className="text-muted">{all.filter((d) => d.status === t.id).length}</span>
                    </button>
                  ))}
                </nav>
                <SearchBox value={q} onChange={setQ} />
              </div>
              {list.length
                ? <DriverTable drivers={list} />
                : <Card><Empty icon={ClipboardList} title={inTab.length ? 'Nobody matches that search' : 'No drivers here'}>{!inTab.length && tab.empty}</Empty></Card>}
            </>
          )
        }}
      </QueryView>
      <Modal open={dialog === 'import'} onOpenChange={close} title="Import leads" description="Drivers whose phone number you already have are skipped.">
        <ImportLeads onDone={() => { close(); setParams({ tab: 'new' }) }} onSkip={close} skipLabel="Cancel" />
      </Modal>
      <Modal open={dialog === 'add'} onOpenChange={close} title="Add a driver" description="The rest is filled in during the call.">
        <AddDriver onCreated={(id) => void navigate(`/drivers/${id}`)} />
      </Modal>
    </Page>
  )
}

function AddDriver({ onCreated }: { onCreated: (id: string) => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const create = useAction(createDriver, onCreated)
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate({ name: name.trim(), phone: phone.trim() }) }}>
      <Field label="Driver name"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Phone number"><Input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      <Button type="submit" variant="primary" busy={create.isPending} disabled={!name.trim() || !phone.trim()}>Add and open profile</Button>
    </form>
  )
}
