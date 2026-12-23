import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { updateWorkspace } from '@/api/auth'
import { useAction } from '@/api/hooks'
import { Button, Card, Confirm, Field, Input, Rows } from '@/components/ui'
import type { CarrierWorkspace, RecruiterWorkspace } from '@/domain/types'
import { Page } from '@/layout/app-layout'
import { useMe, useSessionActions } from '@/layout/session'

export function SettingsPage() {
  const { user, workspace } = useMe()
  const { reset } = useSessionActions()
  return (
    <Page title="Settings" narrow>
      {workspace.kind === 'carrier' ? <CarrierForm workspace={workspace} /> : <RecruiterForm workspace={workspace} />}
      <Card title="Your account"><Rows rows={[{ label: 'Name', value: user.name }, { label: 'Email', value: user.email }]} /></Card>
      <Card title="Demo data">
        <p className="-mt-3 mb-4 text-sm text-muted">This version keeps everything in your browser. Resetting restores the sample drivers and carriers.</p>
        <Confirm
          trigger={<Button variant="danger" busy={reset.isPending}>Reset demo data</Button>} title="Reset everything?" action="Reset" danger
          description="All changes and accounts created in this browser are removed, and you are signed out." onConfirm={() => reset.mutate(undefined)}
        />
      </Card>
    </Page>
  )
}

const name = z.string().trim().min(1, 'Enter the company name.')
/** Links are opened by other users, so only https addresses are accepted. */
const link = z.string().trim().refine((v) => !v || /^https:\/\/\S+$/.test(v), 'Start the link with https://')

function RecruiterForm({ workspace }: { workspace: RecruiterWorkspace }) {
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(z.object({ name })), defaultValues: { name: workspace.name } })
  const save = useAction(updateWorkspace, (_, v) => { reset({ name: v.name }); toast.success('Saved.') })
  return (
    <Card title="Workspace">
      <form noValidate className="space-y-5" onSubmit={handleSubmit((v) => save.mutate(v))}>
        <Field label="Company name" error={errors.name?.message}><Input {...register('name')} /></Field>
        <Button type="submit" variant="primary" disabled={!isDirty} busy={save.isPending}>Save</Button>
      </form>
    </Card>
  )
}

const carrierSchema = z.object({
  name, base: z.string().trim(), telegram: link, whatsapp: link,
  contact: z.object({ name: z.string().trim().min(1, 'Enter a contact person.'), role: z.string().trim(), phone: z.string().trim(), email: z.email('Enter a valid email address.') }),
})
function CarrierForm({ workspace: { name, base, telegram, whatsapp, contact, usdot, mc } }: { workspace: CarrierWorkspace }) {
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(carrierSchema), defaultValues: { name, base, telegram, whatsapp, contact } })
  const save = useAction(updateWorkspace, () => toast.success('Saved.'))
  return (
    <Card title="Company profile">
      <p className="-mt-3 mb-5 text-sm text-muted">Recruiters see this in the carrier directory. USDOT {usdot} and MC {mc} are verified and cannot be changed here.</p>
      <form noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => reset(v) }))}>
        <Field label="Company name" error={errors.name?.message}><Input {...register('name')} /></Field>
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
