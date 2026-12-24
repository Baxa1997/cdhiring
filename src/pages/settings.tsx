import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { updateWorkspace } from '@/api/auth'
import { isDemo } from '@/api/client'
import { useAction } from '@/api/hooks'
import { Button, Card, Confirm, Field, Input, Rows } from '@/components/ui'
import { resetDemo } from '@/demo/client'
import type { CarrierWorkspace, RecruiterWorkspace } from '@/domain/types'
import { Page } from '@/layout/app-layout'
import { useMe } from '@/layout/session'

export function SettingsPage() {
  const { user, workspace } = useMe()
  return (
    <Page title="Settings">
      <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_400px]">
        {workspace.kind === 'carrier' ? <CarrierForm workspace={workspace} /> : <RecruiterForm workspace={workspace} />}
        <div className="space-y-5">
          <Card title="Your account"><Rows rows={[{ label: 'Name', value: user.name }, { label: 'Email', value: user.email }]} /></Card>
          {isDemo && <DemoReset />}
        </div>
      </div>
    </Page>
  )
}

const name = z.string().trim().min(1, 'Enter the company name.')
/** Links are opened by other users, so only https addresses are accepted. */
const link = z.string().trim().refine((v) => !v || /^https:\/\/\S+$/.test(v), 'Start the link with https://')

function RecruiterForm({ workspace }: { workspace: RecruiterWorkspace }) {
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(z.object({ name })), defaultValues: { name: workspace.name } })
  const save = useAction(updateWorkspace, () => toast.success('Saved.'))
  return (
    <Card title="Workspace">
      <form noValidate className="space-y-5" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => reset(v) }))}>
        <Field label="Company name" error={errors.name?.message}><Input {...register('name')} /></Field>
        <Button type="submit" variant="primary" disabled={!isDirty} busy={save.isPending}>Save</Button>
      </form>
    </Card>
  )
}

const carrierSchema = z.object({
  base: z.string().trim(), telegram: link, whatsapp: link,
  contact: z.object({ name: z.string().trim().min(1, 'Enter a contact person.'), role: z.string().trim(), phone: z.string().trim(), email: z.email('Enter a valid email address.') }),
})
function CarrierForm({ workspace: { name, base, telegram, whatsapp, contact, usdot, mc } }: { workspace: CarrierWorkspace }) {
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(carrierSchema), defaultValues: { base, telegram, whatsapp, contact } })
  const save = useAction(updateWorkspace, () => toast.success('Saved.'))
  return (
    <Card title="Company profile">
      <p className="-mt-3 mb-5 text-sm text-muted">Recruiters see this in the carrier directory.</p>
      <Rows rows={[{ label: 'Company name', value: name }, { label: 'USDOT', value: usdot }, { label: 'MC number', value: mc }]} />
      <p className="mt-4 mb-6 text-sm text-muted">These three are verified and cannot be changed here. If your company has a new name, contact cdlhiring.ai.</p>
      <form noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => reset(v) }))}>
        <Field label="Based in"><Input placeholder="City, state" {...register('base')} /></Field>
        <Field label="Contact person" error={errors.contact?.name?.message}><Input {...register('contact.name')} /></Field>
        <Field label="Role"><Input {...register('contact.role')} /></Field>
        <Field label="Phone"><Input type="tel" {...register('contact.phone')} /></Field>
        <Field label="Email" error={errors.contact?.email?.message}><Input type="email" {...register('contact.email')} /></Field>
        <Field label="Telegram group" error={errors.telegram?.message}><Input placeholder="https://" {...register('telegram')} /></Field>
        <Field label="WhatsApp group" error={errors.whatsapp?.message}><Input placeholder="https://" {...register('whatsapp')} /></Field>
        <div className="sm:col-span-2"><Button type="submit" variant="primary" disabled={!isDirty} busy={save.isPending}>Save</Button></div>
      </form>
    </Card>
  )
}

function DemoReset() {
  const reset = useAction(resetDemo, () => window.location.assign('/login'))
  return (
    <Card title="Demo data">
      <p className="-mt-3 mb-5 text-sm text-muted">Puts the sample data back and removes everything you added in this browser.</p>
      <Confirm trigger={<Button busy={reset.isPending}>Reset demo</Button>} title="Reset the demo?" description="All your changes in this browser are lost." action="Reset" danger onConfirm={() => reset.mutate(undefined)} />
    </Card>
  )
}
