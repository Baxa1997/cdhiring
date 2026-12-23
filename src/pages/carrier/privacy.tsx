import { CONTACT_DAYS } from '@/api/recruiter'
import { QueryView } from '@/components/query-view'
import { Card } from '@/components/ui'
import { Page } from '@/layout/app-layout'
import { useLog } from './queries'

const time = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function PrivacyPage() {
  const log = useLog()
  return (
    <Page title="Privacy and log">
      <div className="grid gap-5 @3xl:grid-cols-3">
        <Card title="Visible on a match"><p className="text-sm text-muted">Driver ID, type, experience, states, CDL class, MVR, SAP and PSP, age, loads, miles, pay, routes and ready date.</p></Card>
        <Card title="Locked until the driver agrees"><p className="text-sm text-muted">Name, phone number and email. Contact details typed into notes are hidden too.</p></Card>
        <Card title="How long access lasts"><p className="text-sm text-muted">Contact details are shared with your company only, for {CONTACT_DAYS} days, or until the driver withdraws. They stay available for drivers you hire.</p></Card>
      </div>
      <Card title="Your company's access log">
        <QueryView query={log}>
          {(entries) => entries.length ? (
            <ul className="-my-2.5 divide-y divide-line text-sm">
              {entries.map((e, i) => <li key={i} className="gap-6 py-2.5 sm:flex"><span className="block w-40 shrink-0 text-muted">{time.format(new Date(e.at))}</span><span className="min-w-0 break-words">{e.text}</span></li>)}
            </ul>
          ) : <p className="text-sm text-muted">Nothing viewed or requested yet.</p>}
        </QueryView>
      </Card>
    </Page>
  )
}
