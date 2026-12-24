import { useState } from 'react'
import { declineDriver } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { Button, Choice, Field, Modal, Textarea } from '@/components/ui'

const REASONS = ['Driving record', 'Work history', 'Not enough experience', 'Could not reach the driver', 'Did not show up', 'Position filled', 'Other'] as const

/** A carrier turns a driver down, and tells the recruiter why. */
export function DeclineButton({ driverId, name }: { driverId: string; name: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const decline = useAction(declineDriver, () => setOpen(false))
  const text = details.trim()
  const ready = reason === 'Other' ? !!text : !!reason
  return (
    <>
      <Button size="sm" variant="ghost" className="ml-auto px-2" onClick={() => setOpen(true)}>Decline</Button>
      <Modal open={open} onOpenChange={setOpen} title={`Decline ${name}?`} description="You lose access to the contact details. The recruiter sees your reason.">
        <form
          className="space-y-5"
          onSubmit={(e) => { e.preventDefault(); decline.mutate({ driverId, reason: reason === 'Other' ? text : text ? `${reason}. ${text}` : reason }) }}
        >
          <div>
            <p className="mb-2 text-sm font-medium">Reason</p>
            <Choice label="Reason" options={REASONS} value={reason} onChange={setReason} />
          </div>
          <Field label={reason === 'Other' ? 'What happened?' : 'Details (optional)'} hint="Leave out drug and medical test results.">
            <Textarea className="min-h-18" maxLength={400} value={details} onChange={(e) => setDetails(e.target.value)} />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={!ready} busy={decline.isPending}>Decline driver</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
