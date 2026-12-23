import { ArrowRight, Lock } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import {
  addNote, applyToOffer, CONTACT_DAYS, deleteDriver, endSubmission, moveSubmission, openToWork, recordMissedCall, rejectInterest, updateDriver,
  type CarrierOption, type DriverDetail, type DriverPatch,
} from '@/api/recruiter'
import { ChecksTable } from '@/components/checks-table'
import { CallButton } from '@/components/phone'
import { QueryView } from '@/components/query-view'
import { Button, Card, Confirm, DriverId, Pill, Rows, Tabs, Tag } from '@/components/ui'
import { driverIds, followUp, formatPay, progress, publicRows, stagesFor } from '@/domain/driver'
import { DIRECT_APPLY_SCORE, missedMusts } from '@/domain/matching'
import { STATUS_LABEL, type Driver, type MissedStatus } from '@/domain/types'
import { ActionBar, Page, Toolbar } from '@/layout/app-layout'
import { cn } from '@/lib/cn'
import { formatDay, isoDay } from '@/lib/date'
import { useNoteDraft } from '@/lib/drafts'
import { useGoBack } from '@/lib/navigation'
import { Calls } from './calls'
import { DriverForm } from './driver-form'
import { useDriver } from './queries'

const listPath = (d: Driver) => (d.status === 'open' ? '/open-to-work' : d.status === 'applied' ? '/submissions' : `/leads?tab=${d.status}`)

export function DriverPage() {
  const { id = '' } = useParams()
  const query = useDriver(id)
  const d = query.data?.driver
  const goBack = useGoBack(d ? listPath(d) : '/leads')
  return (
    <Page
      back={goBack}
      title={d ? d.people.map((p) => p.name || 'Unnamed driver').join(' & ') : 'Driver'}
      meta={d && <><DriverId>{driverIds(d)}</DriverId><Tag>{STATUS_LABEL[d.status]}</Tag></>}
      actions={d && <CallButton people={d.people} />}
    >
      <QueryView query={query}>{(detail) => <Profile key={detail.driver.id} detail={detail} />}</QueryView>
    </Page>
  )
}

function Profile({ detail }: { detail: DriverDetail }) {
  const { driver: d, application } = detail
  const navigate = useNavigate()
  const [draft, setDraft] = useState<DriverPatch | null>(null)
  // One column at a time on small screens. Once the profile is out, the next step matters more.
  const [view, setView] = useState<'profile' | 'next' | 'notes'>(d.status === 'open' || application ? 'next' : 'profile')
  const [note, setNote] = useNoteDraft(d.id)
  const value: DriverPatch = draft ?? { type: d.type, people: d.people, profile: d.profile, consent: d.consent }
  const { missing, total } = progress(value)
  const follow = followUp(d, isoDay())
  const ready = !missing.length && value.consent

  const save = useAction(updateDriver, () => setDraft(null))
  const open = useAction(openToWork, (n) => toast.success(n ? `Open to work. ${n} carrier${n > 1 ? 's' : ''} can see this profile now.` : 'Open to work. No carrier reaches a 90% fit yet.'))
  const saveNote = useAction(addNote, () => setNote(''))
  const missed = useAction(recordMissedCall, (_, { status }) => {
    setNote('')
    toast.success(`Moved to ${STATUS_LABEL[status].toLowerCase()}.`)
    void navigate(`/leads?tab=${status}`)
  })
  const remove = useAction(deleteDriver, () => { toast.success('Profile deleted.'); void navigate('/leads') })
  const busy = save.isPending || saveNote.isPending || open.isPending || missed.isPending

  /** Unsaved work is stored before anything else happens. Errors already show as a toast. */
  const saved = async ({ withNote = false } = {}) => {
    try {
      if (draft) await save.mutateAsync({ id: d.id, patch: draft })
      if (withNote && note.trim()) await saveNote.mutateAsync({ driverId: d.id, note: note.trim() })
      return true
    } catch {
      return false
    }
  }

  const callOutcome = (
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
              <Button variant="primary" className="mt-4 w-full" disabled={!ready} busy={busy} onClick={() => void saved({ withNote: true }).then((ok) => ok && open.mutate(d.id))}>Open to work</Button>
              {!ready && <p className="mt-2 text-sm text-muted">{missing.length ? `Still missing: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}.` : 'The driver has to agree first.'}</p>}
            </>
          )}
          <p className="mt-5 mb-2 text-sm font-medium">Did not reach the driver or got a no?</p>
          <div className="flex flex-wrap gap-2">
            {(['voicemail', 'no_answer', 'not_interested'] as MissedStatus[]).map((s) => (
              <Pill key={s} selected={d.status === s} disabled={busy} onClick={() => void saved().then((ok) => ok && missed.mutate({ id: d.id, status: s, note: note.trim() }))}>{STATUS_LABEL[s]}</Pill>
            ))}
          </div>
          {note.trim() && <p className="mt-3 text-sm text-muted">Your unsaved note is saved together with the outcome.</p>}
        </>
      )}
    </Card>
  )

  return (
    <>
      <Toolbar className="@4xl:hidden">
        <Tabs
          label="Part of the profile" value={view} onChange={setView}
          items={[{ id: 'profile', label: 'Profile' }, { id: 'next', label: application ? 'Hiring' : d.status === 'open' ? 'Carriers' : 'Call outcome', count: detail.interested.length || undefined }, { id: 'notes', label: 'Notes' }]}
        />
      </Toolbar>
      <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
        <div className={cn('space-y-4 sm:space-y-5', view !== 'profile' && '@max-4xl:hidden')}>
          <DriverForm value={value} typeLocked={d.status === 'applied'} onChange={setDraft} />
          {Object.keys(d.extra).length > 0 && <Card title="From the imported sheet"><Rows wide rows={Object.entries(d.extra).map(([label, v]) => ({ label, value: v }))} /></Card>}
          {!application && d.status !== 'open' && (
            <Button className="w-full @4xl:hidden" onClick={() => { setView('next'); window.scrollTo(0, 0) }}>Continue to call outcome<ArrowRight className="size-4" aria-hidden /></Button>
          )}
        </div>

        <aside className={cn('space-y-4 sm:space-y-5', view === 'profile' && '@max-4xl:hidden')}>
          <div className={cn(view !== 'next' && '@max-4xl:hidden')}>
            {application ? <Submission detail={detail} /> : d.status !== 'open' && callOutcome}
            {d.status === 'open' && (
              <OfferList
                title="Interested carriers" driver={d} options={detail.interested} unsaved={!!draft} rejectable
                empty={detail.alerted.length ? `Visible to ${detail.alerted.join(', ')}. Carriers that ask for contact details appear here.` : 'No carrier reaches a 90% fit yet.'}
              />
            )}
          </div>
          <Calls driverId={d.id} draft={note} onDraft={setNote} className={cn(view !== 'notes' && '@max-4xl:hidden')} />
          <div className={cn('space-y-4 sm:space-y-5', view !== 'next' && '@max-4xl:hidden')}>
            {!application && follow !== 'exhausted' && ready && !draft && (
              <OfferList title="Your dedicated carriers" driver={d} options={detail.dedicated.filter((x) => !detail.interested.some((i) => i.offer.id === x.offer.id))} unsaved={false} empty="No other dedicated carrier is hiring this driver type for these loads." />
            )}
            {!application && d.status === 'open' && callOutcome}
            {detail.publicProfile && (
              <Card title="What carriers see">
                <p className="-mt-2 mb-4 flex items-center gap-2 text-sm text-muted"><Lock className="size-4 shrink-0" aria-hidden />Name, phone and email stay hidden until you apply.</p>
                <Rows rows={publicRows(detail.publicProfile)} />
              </Card>
            )}
            <Confirm
              trigger={<Button variant="danger" busy={remove.isPending}>Delete profile</Button>}
              title="Delete this profile?" description="The driver's answers, notes, matches and submissions are removed. This cannot be undone." action="Delete profile" danger
              onConfirm={() => remove.mutate(d.id)}
            />
          </div>
        </aside>
      </div>
      <ActionBar className={cn(!draft && 'max-lg:not-tall:static', !draft && view !== 'profile' && '@max-4xl:hidden')}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{total - missing.length} of {total}<span className={cn(draft && 'max-sm:hidden')}> answers</span> filled</p>
          <div className="mt-1.5 h-1.5 max-w-xl overflow-hidden rounded-full bg-active"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((total - missing.length) / total) * 100}%` }} /></div>
        </div>
        {draft && <Button variant="ghost" onClick={() => setDraft(null)}>Discard</Button>}
        <Button variant="primary" disabled={!draft} busy={save.isPending} onClick={() => void saved().then((ok) => ok && toast.success('Saved.'))}>{draft ? 'Save' : 'Saved'}</Button>
      </ActionBar>
    </>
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
            <details className="mt-2 text-sm"><summary className="w-fit py-1 font-medium text-muted hover:text-ink pointer-coarse:py-3">Compare requirements</summary><div className="mt-2"><ChecksTable evaluation={evaluation} driver={driver} offer={offer} /></div></details>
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
