import { ChevronRight, CircleCheck, Hourglass, Megaphone, MessageCircleQuestion, PhoneCall, Undo2, UserCog, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { DriverListItem, Placement, SubmissionItem } from '@/api/recruiter'
import { QueryView } from '@/components/query-view'
import { Card, Empty, Rows, Stats } from '@/components/ui'
import { contactAccess, followUp, stagesFor } from '@/domain/driver'
import { STATUS_LABEL } from '@/domain/types'
import { Page } from '@/layout/app-layout'
import { formatDay, isoDay } from '@/lib/date'
import { useMe } from '@/layout/session'
import { useWaiting } from '@/pages/admin/queries'
import { ImportLeads } from './import-leads'
import { useDrivers, usePlacements, useSubmissions } from './queries'

export function RecruiterHome() {
  const drivers = useDrivers()
  const submissions = useSubmissions()
  const placements = usePlacements()
  const navigate = useNavigate()
  const [skipped, setSkipped] = useState(false)
  const firstRun = drivers.data?.length === 0 && !skipped
  return (
    <Page title="Home" narrow={firstRun}>
      {firstRun ? (
        <Card title="Bring in your first drivers">
          <p className="-mt-3 mb-5 text-muted">Paste a list from your sheet or upload the file. You can add more at any time.</p>
          <ImportLeads onDone={() => void navigate('/leads')} onSkip={() => setSkipped(true)} skipLabel="Skip" />
        </Card>
      ) : (
        <QueryView query={drivers}>{(d) => <QueryView query={submissions}>{(s) => <QueryView query={placements}>{(p) => <Dashboard drivers={d} submissions={s} placements={p} />}</QueryView>}</QueryView>}</QueryView>
      )}
    </Page>
  )
}

interface Todo { key: string; to: string; icon: LucideIcon; title: string; text: string }

function Dashboard({ drivers, submissions, placements }: { drivers: DriverListItem[]; submissions: SubmissionItem[]; placements: Placement[] }) {
  const today = isoDay()
  const waiting = useWaiting(useMe().user.admin)
  const name = (d: DriverListItem) => d.people.map((p) => p.name || d.id).join(' & ')
  const todos: Todo[] = [
    ...(waiting ? [{ key: 'admin', to: '/admin', icon: UserCog, title: 'Admin', text: `${waiting} carrier${waiting > 1 ? 's wait' : ' waits'} for approval` }] : []),
    ...drivers.filter((d) => d.interested).map((d) => ({
      key: `i${d.id}`, to: `/drivers/${d.id}`, icon: Megaphone, title: name(d), text: `${d.interested} carrier${d.interested > 1 ? 's want' : ' wants'} this driver's contact details${d.questions ? `, ${d.questions} want${d.questions > 1 ? '' : 's'} more info` : ''}`,
    })),
    ...drivers.filter((d) => d.questions && !d.interested).map((d) => ({
      key: `q${d.id}`, to: `/drivers/${d.id}`, icon: MessageCircleQuestion, title: name(d), text: d.questions > 1 ? `${d.questions} carriers want more info` : '1 carrier wants more info',
    })),
    ...submissions.filter((s) => s.application.declined).map((s) => ({ key: `x${s.driver.id}`, to: '/submissions', icon: Undo2, title: s.driver.name, text: `Declined by ${s.carrierName}` })),
    ...submissions.flatMap((s) => {
      const access = contactAccess(s.application)
      if (access !== 'soon' && access !== 'ended') return []
      return [{ key: `c${s.driver.id}`, to: `/drivers/${s.driver.id}`, icon: Hourglass, title: s.driver.name, text: access === 'ended' ? `${s.carrierName} can no longer see the contact details` : `Contact access for ${s.carrierName} ends ${formatDay(s.application.contactUntil)}` }]
    }),
    ...drivers.filter((d) => followUp(d, today) === 'due').map((d) => ({ key: `f${d.id}`, to: `/drivers/${d.id}`, icon: PhoneCall, title: name(d), text: `Follow-up call due (${STATUS_LABEL[d.status].toLowerCase()})` })),
  ]
  const active = submissions.filter((s) => !s.application.declined && !s.application.hiredOn)
  return (
    <>
      <Stats items={[
        { label: 'New leads', value: drivers.filter((d) => d.status === 'new').length },
        { label: 'Open to work', value: drivers.filter((d) => d.status === 'open').length },
        { label: 'In hiring', value: active.length },
        { label: 'Placements', value: placements.length },
      ]} />
      <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card title="Needs your attention">
          {todos.length ? (
            <ul className="-mx-2">
              {todos.map(({ key, to, icon: Icon, title, text }) => (
                <li key={key}>
                  <Link to={to} className="flex items-center gap-3.5 rounded-xl px-2 py-2.5 hover:bg-hover">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-canvas"><Icon className="size-4 text-muted" aria-hidden /></span>
                    <span className="min-w-0 flex-1"><strong className="block font-semibold">{title}</strong><span className="block text-sm text-muted">{text}</span></span>
                    <ChevronRight className="size-4 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Empty icon={CircleCheck} title="All caught up" />}
        </Card>
        <Card title="In hiring" action={<Link to="/submissions" className="-my-3 py-3 text-sm font-semibold underline-offset-4 hover:underline">Open board</Link>}>
          {active.length
            ? <Rows rows={active.map((s) => ({ label: `${s.driver.name}, ${s.carrierName}`, value: stagesFor(s.driver.type)[s.application.stage] }))} />
            : <p className="text-sm text-muted">No driver is in the hiring process right now.</p>}
        </Card>
      </div>
    </>
  )
}
