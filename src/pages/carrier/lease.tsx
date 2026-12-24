import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { saveLease } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { Button, Card, Confirm, Field, Input, Textarea } from '@/components/ui'
import type { Lease } from '@/domain/types'

const WEEKLY = 'Enter a weekly payment between $1 and $10,000.'
const schema = z.object({
  weekly: z.number(WEEKLY).min(1, WEEKLY).max(10_000, WEEKLY),
  term: z.string().trim().min(1, 'Enter how long the lease runs.'),
  note: z.string().trim(),
})

/** One lease offer per carrier, for owner operators who need a truck. */
export function LeaseForm({ lease }: { lease: Lease | null }) {
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(schema), defaultValues: lease ?? { weekly: undefined, term: '', note: '' } })
  const save = useAction(saveLease, (_, saved) => {
    reset(saved ?? { weekly: undefined, term: '', note: '' })
    toast.success(saved ? 'Recruiters can see your lease offer.' : 'Lease offer removed.')
  })
  return (
    <Card title="Lease offer" className="max-w-3xl">
      <p className="-mt-3 mb-5 text-sm text-muted">For drivers who want to lease a truck from you. Recruiters see it in the carrier directory and next to your owner operator offers.</p>
      <form noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v))}>
        <Field label="Weekly payment, $" error={errors.weekly?.message}><Input type="number" min={1} step="any" placeholder="e.g. 420" aria-invalid={!!errors.weekly} {...register('weekly', { valueAsNumber: true })} /></Field>
        <Field label="Term" error={errors.term?.message}><Input maxLength={100} placeholder="e.g. 12 months" aria-invalid={!!errors.term} {...register('term')} /></Field>
        <Field label="Details" className="sm:col-span-2" hint="The truck, the down payment, who pays for insurance and repairs, and what happens at the end.">
          <Textarea maxLength={1000} {...register('note')} />
        </Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" variant="primary" disabled={!isDirty} busy={save.isPending}>{lease ? 'Save' : 'Publish'}</Button>
          {lease && (
            <Confirm
              trigger={<Button variant="danger" disabled={save.isPending}>Remove</Button>} title="Remove the lease offer?" action="Remove" danger
              description="Recruiters no longer see it. Your hiring offers stay." onConfirm={() => save.mutate(null)}
            />
          )}
        </div>
      </form>
    </Card>
  )
}
