import { ArrowLeft, Lock } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import {
  applyToOffer, CONTACT_DAYS, deleteDriver, endSubmission, moveSubmission, openToWork, recordMissedCall, rejectInterest, updateDriver,
  type CarrierOption, type DriverDetail, type DriverPatch,
} from '@/api/recruiter'
import { ChecksTable } from '@/components/checks-table'
import { QueryView } from '@/components/query-view'
import { Button, Card, Confirm, DriverId, Pill, Rows, Tag } from '@/components/ui'
import { driverIds, followUp, formatPay, progress, publicRows, stagesFor } from '@/domain/driver'
import { DIRECT_APPLY_SCORE, missedMusts } from '@/domain/matching'
import { STATUS_LABEL, type Driver, type MissedStatus } from '@/domain/types'
import { Page } from '@/layout/app-layout'
import { formatDay, isoDay } from '@/lib/date'
import { DriverForm } from './driver-form'
import { useDriver } from './queries'

const listPath = (d: Driver) => (d.status === 'open' ? '/open-to-work' : d.status === 'applied' ? '/submissions' : `/leads?tab=${d.status}`)

export function DriverPage() {
  const { id = '' } = useParams()
  const query = useDriver(id)
  const navigate = useNavigate()
  const d = query.data?.driver
  return (
    <Page
      title={
        <span className="flex min-w-0 items-center gap-2">
          <button type="button" aria-label="Back to list" onClick={() => void navigate(d ? listPath(d) : '/leads')} className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-hover"><ArrowLeft className="size-[18px]" /></button>
          <span className="truncate">{d ? d.people.map((p) => p.name || 'Unnamed driver').join(' & ') : 'Driver'}</span>
        </span>
      }
      actions={d && <><DriverId>{driverIds(d)}</DriverId><Tag>{STATUS_LABEL[d.status]}</Tag></>}
    >
      <QueryView query={query}>{(detail) => <Profile key={detail.driver.id} detail={detail} />}</QueryView>
    </Page>
  )
}

function Profile({ detail }: { detail: DriverDetail }) {
  const { driver: d, application } = detail
  const navigate = useNavigate()
  const [draft, setDraft] = useState<DriverPatch | null>(null)
  const value: DriverPatch = draft ?? { type: d.type, people: d.people, profile: d.profile, consent: d.consent }
  const { missing, total } = progress(value)
  const follow = followUp(d, isoDay())
  const ready = !missing.length && value.consent

  const save = useAction(updateDriver, () => setDraft(null))
  const open = useAction(openToWork, (n) => toast.success(n ? `Open to work. ${n} carrier${n > 1 ? 's' : ''} can see this profile now.` : 'Open to work. No carrier reaches a 90% fit yet.'))
  const missed = useAction(recordMissedCall, (_, { status }) => {
    toast.success(`Moved to ${STATUS_LABEL[status].toLowerCase()}.`)
    void navigate(`/leads?tab=${status}`)
  })
  const remove = useAction(deleteDriver, () => { toast.success('Profile deleted.'); void navigate('/leads') })
  const busy = save.isPending || open.isPending || missed.isPending

  /** Unsaved answers are stored before anything else happens. Errors already show as a toast. */
  const saved = async () => {
    if (!draft) return true
    try {
      await save.mutateAsync({ id: d.id, patch: draft })
      return true
    } catch {
      return false
    }
  }
  const outcome = async (run: () => void) => { if (await saved()) run() }

  return (
    <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
      <div className="space-y-5">
        <DriverForm value={value} typeLocked={d.status === 'applied'} onChange={setDraft} />
        {Object.keys(d.extra).length > 0 && <Card title="From the imported sheet"><Rows wide rows={Object.entries(d.extra).map(([label, v]) => ({ label, value: v }))} /></Card>}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel p-3 pl-5 shadow-lg">
          <div className="min-w-40 flex-1">
            <p className="text-sm font-medium">{total - missing.length} of {total} answers filled</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-active"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((total - missing.length) / total) * 100}%` }} /></div>
          </div>
          <div className="flex gap-2">
            {draft && <Button variant="ghost" onClick={() => setDraft(null)}>Discard</Button>}
            <Button variant="primary" disabled={!draft} busy={save.isPending} onClick={() => void saved().then((ok) => ok && toast.success('Saved.'))}>{draft ? 'Save' : 'Saved'}</Button>
          </div>
        </div>
      </div>

      <aside className="space-y-5">
        {application ? <Submission detail={detail} /> : (
          <Card title="Call outcome">
            {follow === 'due' && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Follow-up call due today. If there is no answer again, this lead is closed.</p>}
            {follow === 'exhausted' ? (
              <p className="text-sm text-muted">No answer after the follow-up. This lead is closed and can only be deleted.</p>
            ) : (
              <>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-canvas p-3.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={value.consent} onChange={(e) => setDraft({ ...value, consent: e.target.checked })} />
                  The driver agreed to share an anonymous profile with carriers
                </label>
                {d.status !== 'open' && (
                  <>
                    <Button variant="primary" className="mt-4 w-full" disabled={!ready} busy={busy} onClick={() => void outcome(() => open.mutate(d.id))}>Open to work</Button>
                    {!ready && <p className="mt-2 text-sm text-muted">{missing.length ? `Still missing: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}.` : 'The driver has to agree first.'}</p>}
                  </>
                )}
                <p className="mt-5 mb-2 text-sm font-medium">Did not reach the driver or got a no?</p>
                <div className="flex flex-wrap gap-2">
                  {(['voicemail', 'no_answer', 'not_interested'] as MissedStatus[]).map((s) => (
                    <Pill key={s} selected={d.status === s} disabled={busy} onClick={() => void outcome(() => missed.mutate({ id: d.id, status: s }))}>{STATUS_LABEL[s]}</Pill>
                  ))}
                </div>
              </>
            )}
          </Card>
        )}

        {d.status === 'open' && (
          <OfferList
            title="Interested carriers" driver={d} options={detail.interested} unsaved={!!draft} rejectable
            empty={detail.alerted.length ? `Visible to ${detail.alerted.join(', ')}. Carriers that ask for contact details appear here.` : 'No carrier reaches a 90% fit yet.'}
          />
        )}
        {!application && follow !== 'exhausted' && ready && !draft && (
          <OfferList title="Your dedicated carriers" driver={d} options={detail.dedicated.filter((x) => !detail.interested.some((i) => i.offer.id === x.offer.id))} unsaved={false} empty="No other dedicated carrier is hiring this driver type for these loads." />
        )}
        {detail.publicProfile && (
          <Card title="What carriers see">
            <p className="-mt-2 mb-4 flex items-center gap-2 text-sm text-muted"><Lock className="size-4 shrink-0" aria-hidden />Name, phone and email stay hidden until you apply.</p>
            <Rows rows={publicRows(detail.publicProfile)} />
          </Card>
        )}
        <Confirm
          trigger={<Button variant="danger" busy={remove.isPending}>Delete profile</Button>}
          title="Delete this profile?" description="The driver's answers, matches and submissions are removed. This cannot be undone." action="Delete profile" danger
          onConfirm={() => remove.mutate(d.id)}
        />
      </aside>
    </div>
  )
}

function OfferList({ title, driver, options, empty, unsaved, rejectable }: { title: string; driver: Driver; options: CarrierOption[]; empty: string; unsaved: boolean; rejectable?: boolean }) {
  const apply = useAction(applyToOffer, () => toast.success('Submitted. The carrier can see the contact details now.'))
  const reject = useAction(rejectInterest)
  return (
    <Card title={title}>
      {!options.length && <p className="text-sm text-muted">{empty}</p>}
      <ul className="divide-y divide-line">
        {options.map(({ carrier, offer, evaluation, canApply }) => (
          <li key={offer.id} className="py-4 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <div><p className="font-semibold">{carrier.name}</p><p className="text-sm text-muted">{offer.title} · up to {formatPay(offer.pay, offer.payUnit)}</p></div>
              <Tag tone={evaluation.eligible ? 'green' : 'neutral'}>{evaluation.score}% fit</Tag>
            </div>
            {!evaluation.eligible && missedMusts(evaluation).length > 0 && <p className="mt-2 text-sm text-amber-800">Misses a must-have: {missedMusts(evaluation).join(', ').toLowerCase()}</p>}
            <details className="mt-2 text-sm"><summary className="w-fit font-medium text-muted hover:text-ink">Compare requirements</summary><div className="mt-2"><ChecksTable evaluation={evaluation} driver={driver} offer={offer} /></div></details>
            <div className="mt-3 flex flex-wrap gap-2">
              {canApply ? (
                <Confirm
                  trigger={<Button size="sm" variant="primary" disabled={unsaved} busy={apply.isPending}>Apply</Button>}
                  title={`Apply to ${carrier.name}?`}
                  description={`Make sure the driver agreed to this carrier. ${carrier.name} gets the name, phone and email for ${CONTACT_DAYS} days, and other carriers stop seeing the profile.`}
                  action="Driver agreed, apply" onConfirm={() => apply.mutate({ driverId: driver.id, offerId: offer.id })}
                />
              ) : <p className="text-sm text-muted">{rejectable ? 'This offer is no longer open.' : `Applying needs a fit above ${DIRECT_APPLY_SCORE}%.`}</p>}
              {rejectable && <Button size="sm" disabled={reject.isPending} onClick={() => reject.mutate({ driverId: driver.id, carrierId: carrier.id })}>Reject</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Submission({ detail: { driver, application } }: { detail: DriverDetail }) {
  const move = useAction(moveSubmission)
  const end = useAction(endSubmission, () => toast.success('Back in open to work. The carrier can no longer see this driver.'))
  const { application: a, carrierName, offerTitle } = application!
  return (
    <Card title={carrierName} action={a.declined ? <Tag tone="red">Declined</Tag> : a.hiredOn ? <Tag tone="green">Hired {formatDay(a.hiredOn)}</Tag> : undefined}>
      <Rows rows={[
        { label: 'Offer', value: offerTitle }, { label: 'Applied on', value: formatDay(a.appliedOn) },
        ...(a.hiredOn ? [] : [{ label: 'Contact shared until', value: formatDay(a.contactUntil) }]), { label: 'Last update by', value: a.updatedBy },
      ]} />
      {!a.declined && (
        <>
          <p className="mt-5 mb-2 text-sm font-medium">Hiring stage</p>
          <div className="flex flex-wrap gap-2">
            {stagesFor(driver.type!).map((label, stage) => <Pill key={label} selected={a.stage === stage} disabled={move.isPending} onClick={() => move.mutate({ driverId: driver.id, stage })}>{label}</Pill>)}
          </div>
        </>
      )}
      {!a.hiredOn && (
        <div className="mt-5">
          {a.declined ? <Button variant="primary" busy={end.isPending} onClick={() => end.mutate(driver.id)}>Return to open to work</Button> : (
            <Confirm
              trigger={<Button busy={end.isPending}>Driver withdrew</Button>} title="Withdraw this driver?" action="Withdraw"
              description={`${carrierName} loses access to the profile and contact details. The driver returns to open to work.`} onConfirm={() => end.mutate(driver.id)}
            />
          )}
        </div>
      )}
    </Card>
  )
}
