import { useState } from 'react'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import { CONTACT_DAYS, endPlacement, endSubmission, extendContact, moveSubmission, type DriverDetail, type PastSubmission } from '@/api/recruiter'
import { Button, Card, Confirm, Field, Input, Modal, Pill, Rows, Tag } from '@/components/ui'
import { contactAccess, stagesFor } from '@/domain/driver'
import { formatDay, isoDay, usDay } from '@/lib/date'

/** Where the driver stands with the carrier they are submitted to. */
export function Submission({ detail: { driver, application } }: { detail: DriverDetail }) {
  const move = useAction(moveSubmission)
  const end = useAction(endSubmission, () => toast.success('Back in open to work. The carrier can no longer see this driver.'))
  const extend = useAction(extendContact, () => toast.success(`Contact details shared for ${CONTACT_DAYS} more days.`))
  const { application: a, carrierName, offerTitle } = application!
  const access = contactAccess(a)
  return (
    <Card title={carrierName} action={a.declined ? <Tag tone="red">Declined</Tag> : a.hiredOn ? <Tag tone="green">Hired {formatDay(a.hiredOn)}</Tag> : undefined}>
      {a.declined && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm break-words whitespace-pre-line text-red-900">{a.declineReason || 'No reason given.'}</p>}
      {access === 'ended' && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{carrierName} can no longer see the contact details. Extend the access if hiring goes on.</p>}
      <Rows rows={[
        { label: 'Offer', value: offerTitle }, { label: 'Applied on', value: formatDay(a.appliedOn) },
        ...(access ? [{ label: access === 'ended' ? 'Contact access ended' : 'Contact shared until', value: formatDay(a.contactUntil) }] : []),
        { label: 'Last update by', value: a.updatedBy },
      ]} />
      {access && a.contactUntil <= usDay(7) && (
        <Confirm
          trigger={<Button size="sm" className="mt-4" variant={access === 'ok' ? 'outline' : 'primary'} busy={extend.isPending}>Extend contact access</Button>}
          title="Extend contact access?" action="Driver agreed, extend"
          description={`Make sure the driver still wants this job. ${carrierName} keeps the name, phone and email until ${formatDay(usDay(CONTACT_DAYS))}.`}
          onConfirm={() => extend.mutate(driver.id)}
        />
      )}
      {!a.declined && (
        <>
          <p className="mt-5 mb-2 text-sm font-medium">Hiring stage</p>
          <div className="flex flex-wrap gap-2">
            {stagesFor(driver.type!).map((label, stage) => <Pill key={label} selected={a.stage === stage} disabled={move.isPending} onClick={() => move.mutate({ driverId: driver.id, stage })}>{label}</Pill>)}
          </div>
        </>
      )}
      <div className="mt-5">
        {a.hiredOn ? <LeftButton driverId={driver.id} carrierName={carrierName} hiredOn={a.hiredOn} />
          : a.declined ? <Button variant="primary" busy={end.isPending} onClick={() => end.mutate(driver.id)}>Return to open to work</Button> : (
            <Confirm
              trigger={<Button busy={end.isPending}>Driver withdrew</Button>} title="Withdraw this driver?" action="Withdraw"
              description={`${carrierName} loses access to the profile and contact details. The driver returns to open to work.`} onConfirm={() => end.mutate(driver.id)}
            />
          )}
      </div>
    </Card>
  )
}

/** Ends a placement, so the driver can be offered to other carriers. */
function LeftButton({ driverId, carrierName, hiredOn }: { driverId: string; carrierName: string; hiredOn: string }) {
  const today = isoDay() < hiredOn ? hiredOn : isoDay()
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState(today)
  const end = useAction(endPlacement, () => toast.success('Moved to new leads. The placement keeps both dates.'))
  return (
    <>
      <Button onClick={() => setOpen(true)}>Driver left the job</Button>
      <Modal open={open} onOpenChange={setOpen} title={`Left ${carrierName}?`} description="The driver goes back to your new leads, and the carrier loses access. Nothing is shared until the driver agrees again.">
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); end.mutate({ driverId, leftOn: day }) }}>
          <Field label="Last day"><Input type="date" required min={hiredOn} max={today} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!day} busy={end.isPending}>Move to new leads</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

const OUTCOME = { declined: 'Declined', withdrawn: 'Driver withdrew', left: 'Hired, then left' } as const

/** Carriers that already had this driver, so nobody is submitted twice by accident. */
export function PastSubmissions({ list }: { list: PastSubmission[] }) {
  return (
    <Card title="Earlier submissions">
      <ul className="divide-y divide-line text-sm">
        {list.map((s) => (
          <li key={s.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3"><p className="min-w-0 font-semibold break-words">{s.carrierName}</p><Tag tone={s.outcome === 'declined' ? 'red' : 'neutral'}>{OUTCOME[s.outcome]}</Tag></div>
            <p className="text-muted">{s.offerTitle}</p>
            <p className="text-muted">{formatDay(s.appliedOn)} – {formatDay(s.endedOn)}</p>
            {s.reason && <p className="mt-1 break-words whitespace-pre-line">{s.reason}</p>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
