import { CONTACT_DAYS } from '@/api/recruiter'
import { QueryView } from '@/components/query-view'
import { Card, Rows } from '@/components/ui'
import { Page } from '@/layout/app-layout'
import { useLog } from './queries'

const time = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function PrivacyPage() {
  const log = useLog()
  return (
    <Page title="Privacy and log">
      <div className="grid gap-5 md:grid-cols-3">
        <Card title="Visible on a match"><p className="text-sm text-muted">Driver ID, type, experience, states, CDL class, MVR, SAP and PSP, age, loads, miles, pay, routes and ready date.</p></Card>
        <Card title="Locked until the driver agrees"><p className="text-sm text-muted">Name, phone number and email. Contact details typed into notes are hidden too.</p></Card>
        <Card title="How long access lasts"><p className="text-sm text-muted">Contact details are shared with your company only, for {CONTACT_DAYS} days, or until the driver withdraws. They stay available for drivers you hire.</p></Card>
      </div>
      <Card title="Your company's access log">
        <QueryView query={log}>
          {(entries) => entries.length ? <Rows rows={entries.map((e) => ({ label: time.format(new Date(e.at)), value: e.text }))} /> : <p className="text-sm text-muted">Nothing viewed or requested yet.</p>}
        </QueryView>
      </Card>
    </Page>
  )
}
