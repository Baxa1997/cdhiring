import { zodResolver } from '@hookform/resolvers/zod'
import { Truck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import type { CarrierWorkspace } from '@/domain/types'
import { login, requestPasswordReset, resubmitCompany, setPassword, signup } from '@/api/auth'
import { isDemo } from '@/api/client'
import { useAction } from '@/api/hooks'
import { approveDemoCarrier } from '@/demo/client'
import { buttonClass } from '@/components/styles'
import { Button, Choice, Field, Input } from '@/components/ui'
import { useSession, useSessionActions } from '@/layout/session'

function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center sm:py-10">
      <p className="mb-7 flex items-center gap-2.5 text-lg font-bold">
        <span className="grid size-9 place-items-center rounded-xl bg-primary text-white"><Truck className="size-5" aria-hidden /></span>cdlhiring.ai
      </p>
      <div className="w-full max-w-[440px] rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-1 mb-6 text-muted">{subtitle}</p>
        {children}
      </div>
      {footer && <p className="mt-5 text-muted">{footer}</p>}
    </main>
  )
}
const textLink = 'inline-block py-3 -my-3 font-semibold text-ink underline underline-offset-4'

/** Also for a Supabase database that holds supabase/seed.sql. */
const showDemo = isDemo || import.meta.env.VITE_DEMO_LOGIN === 'true'

const loginSchema = z.object({ email: z.email('Enter a valid email address.'), password: z.string().min(1, 'Enter your password.') })

export function LoginPage() {
  const navigate = useNavigate()
  const { register, handleSubmit, setValue, formState: { errors } } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const signIn = useAction(login, () => void navigate('/'), { quiet: true })
  const fillDemo = () => {
    setValue('email', 'demo@example.com', { shouldValidate: true })
    setValue('password', 'demo1234', { shouldValidate: true })
  }
  return (
    <AuthCard title="Sign in" subtitle="Manage drivers, matches and hiring in one place." footer={<>New here? <Link className={textLink} to="/signup">Create an account</Link></>}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => signIn.mutate(v))}>
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" placeholder="you@company.com" aria-invalid={!!errors.email} {...register('email')} /></Field>
        <Field label="Password" error={errors.password?.message ?? signIn.error?.message}><Input type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} /></Field>
        <Button type="submit" variant="primary" className="w-full" busy={signIn.isPending}>Sign in</Button>
        {!isDemo && <p className="text-center text-sm"><Link className={textLink} to="/forgot-password">Forgot password?</Link></p>}
      </form>
      {showDemo && <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-line bg-canvas py-3 pr-3 pl-4 text-sm">
        <span><strong className="font-semibold">Demo account</strong><br /><span className="text-muted">Recruiter and carrier workspaces</span></span>
        <Button size="sm" onClick={fillDemo}>Fill in</Button>
      </div>}
    </AuthCard>
  )
}

const numbers = { usdot: z.string().trim().regex(/^\d{1,8}$/, 'Enter digits only.'), mc: z.string().trim().regex(/^\d{1,8}$/, 'Enter digits only.') }
const signupSchema = z
  .object({
    kind: z.enum(['recruiter', 'carrier', 'member']),
    name: z.string().trim().min(1, 'Enter your name.'),
    company: z.string().trim(),
    email: z.email('Enter a valid email address.'),
    password: z.string().min(8, 'Use at least 8 characters.'),
    usdot: z.string().trim(),
    mc: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== 'member' && !v.company) ctx.addIssue({ code: 'custom', path: ['company'], message: 'Enter the company name.' })
    if (v.kind !== 'carrier') return
    for (const key of ['usdot', 'mc'] as const)
      for (const { message } of numbers[key].safeParse(v[key]).error?.issues ?? []) ctx.addIssue({ code: 'custom', path: [key], message })
  })

export function SignupPage() {
  const navigate = useNavigate()
  const { register, handleSubmit, setValue, control, formState: { errors } } = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { kind: 'recruiter' as 'recruiter' | 'carrier' | 'member', name: '', company: '', email: '', password: '', usdot: '', mc: '' },
  })
  const kind = useWatch({ control, name: 'kind' })
  const create = useAction(signup, ({ confirmEmail }) => { if (!confirmEmail) void navigate('/') })
  if (create.data?.confirmEmail) return <AuthCard title="Check your email" subtitle={`We sent a link to ${create.variables.email}. Open it to finish creating your account.`}><Link className={textLink} to="/login">Back to sign in</Link></AuthCard>
  return (
    <AuthCard title="Create an account" subtitle="Choose how you use cdlhiring.ai." footer={<>Already have an account? <Link className={textLink} to="/login">Sign in</Link></>}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => create.mutate(v))}>
        <Choice label="Account type" value={kind} onChange={(v) => setValue('kind', v)} options={[{ id: 'recruiter', label: 'I recruit drivers' }, { id: 'carrier', label: 'I am a carrier' }, { id: 'member', label: 'Join my company' }]} />
        <Field label="Full name" error={errors.name?.message}><Input autoComplete="name" {...register('name')} /></Field>
        {kind !== 'member' && <Field label="Company" error={errors.company?.message}><Input autoComplete="organization" {...register('company')} /></Field>}
        {kind === 'carrier' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="USDOT number" error={errors.usdot?.message}><Input inputMode="numeric" {...register('usdot')} /></Field>
            <Field label="MC number" error={errors.mc?.message}><Input inputMode="numeric" {...register('mc')} /></Field>
          </div>
        )}
        <Field label="Work email" error={errors.email?.message} hint={kind === 'member' ? 'The address your company was given access for.' : undefined}><Input type="email" autoComplete="email" {...register('email')} /></Field>
        <Field label="Password" error={errors.password?.message} hint={isDemo ? 'Demo: the account exists in this browser only. Do not use a real password.' : 'At least 8 characters.'}><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
        <Button type="submit" variant="primary" className="w-full" busy={create.isPending}>{kind === 'carrier' ? 'Send for verification' : 'Create account'}</Button>
      </form>
    </AuthCard>
  )
}

const emailSchema = loginSchema.pick({ email: true })
export function ForgotPasswordPage() {
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } })
  const send = useAction(requestPasswordReset)
  const back = <Link className={textLink} to="/login">Back to sign in</Link>
  if (send.isSuccess) return <AuthCard title="Check your email" subtitle={`If ${send.variables} has an account, a link to set a new password is on its way.`}>{back}</AuthCard>
  return (
    <AuthCard title="Reset your password" subtitle="We will email you a link to set a new one." footer={back}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => send.mutate(v.email))}>
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email')} /></Field>
        <Button type="submit" variant="primary" className="w-full" busy={send.isPending}>Send link</Button>
      </form>
    </AuthCard>
  )
}

const passwordSchema = z.object({ password: z.string().min(8, 'Use at least 8 characters.') })
export function NewPasswordPage() {
  const navigate = useNavigate()
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { password: '' } })
  const save = useAction(setPassword, () => { toast.success('Password changed.'); void navigate('/', { replace: true }) })
  return (
    <AuthCard title="Set a new password" subtitle="You stay signed in on this device.">
      <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v.password))}>
        <Field label="New password" error={errors.password?.message}><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
        <Button type="submit" variant="primary" className="w-full" busy={save.isPending}>Save password</Button>
      </form>
    </AuthCard>
  )
}

const SignOut = () => {
  const { signOut } = useSessionActions()
  return <Button onClick={() => signOut.mutate(undefined)}>Sign out</Button>
}

/** For people who wait for somebody else. An administrator gets to the admin page from here. */
function WaitingActions({ children }: { children?: ReactNode }) {
  const session = useSession()
  return (
    <div className="flex flex-wrap gap-2">
      {children}
      {session.data?.user.admin && <Link className={buttonClass('primary')} to="/admin">Open admin page</Link>}
      <Button busy={session.isFetching} onClick={() => void session.refetch()}>Check again</Button>
      <SignOut />
    </div>
  )
}

export function VerificationPage() {
  const { usdot, mc, name, id, blockReason } = useSession().data!.workspace as CarrierWorkspace
  const approve = useAction(approveDemoCarrier)
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(z.object(numbers)), defaultValues: { usdot, mc } })
  const send = useAction(resubmitCompany, (_, v) => { reset(v); toast.success('Sent. We will check the new numbers.') })
  return (
    <AuthCard
      title={blockReason ? 'Access is blocked' : 'Verification pending'}
      subtitle={blockReason ? `${name} cannot use cdlhiring.ai right now.` : `We are checking the USDOT and MC numbers of ${name}. Driver profiles stay hidden until this is done.`}
    >
      {blockReason && <p className="mb-5 rounded-xl bg-red-50 p-3 text-sm break-words whitespace-pre-line text-red-900">{blockReason}</p>}
      <form noValidate className="mb-6 grid items-start gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => send.mutate(v))}>
        <Field label="USDOT number" error={errors.usdot?.message}><Input inputMode="numeric" {...register('usdot')} /></Field>
        <Field label="MC number" error={errors.mc?.message}><Input inputMode="numeric" {...register('mc')} /></Field>
        {isDirty && <Button type="submit" variant="primary" className="sm:col-span-2" busy={send.isPending}>Send corrected numbers</Button>}
      </form>
      <WaitingActions>{isDemo && <Button variant="primary" busy={approve.isPending} onClick={() => approve.mutate(id)}>Demo: approve</Button>}</WaitingActions>
    </AuthCard>
  )
}
export function NoWorkspacePage() {
  const email = useSession().data?.user.email
  return <AuthCard title="No company yet" subtitle={`Ask your company or cdlhiring.ai to give ${email} access. Then check again here.`}><WaitingActions /></AuthCard>
}

export const LoadFailedPage = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <AuthCard title="Could not load your account" subtitle={message}><div className="flex gap-2"><Button variant="primary" onClick={onRetry}>Try again</Button><SignOut /></div></AuthCard>
)
export const NotConfiguredPage = () => (
  <AuthCard title="Supabase is not connected" subtitle="Only one of VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY is set. Set both, or neither for the demo, then build again: on Vercel redeploy, on your computer restart the dev server.">
    <p className="text-sm text-muted">The README explains where to find both.</p>
  </AuthCard>
)
