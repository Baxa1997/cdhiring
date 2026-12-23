import { ArrowLeft, ChevronDown, LoaderCircle, X, type LucideIcon } from 'lucide-react'
import { AlertDialog, Dialog } from 'radix-ui'
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'outline' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:bg-zinc-700',
  outline: 'border border-line bg-panel hover:bg-hover',
  ghost: 'hover:bg-hover',
  danger: 'border border-red-200 bg-panel text-red-700 hover:bg-red-50',
}
export function Button({ variant = 'outline', size = 'md', busy, className, children, disabled, ...props }: ComponentProps<'button'> & { variant?: Variant; size?: 'sm' | 'md'; busy?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-9 px-3 text-sm pointer-coarse:h-11' : 'h-11 px-5',
        variants[variant],
        className,
      )}
      {...props}
    >
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

/** A square button that holds only an icon. */
export const iconButton = 'grid size-9 shrink-0 place-items-center rounded-lg hover:bg-hover pointer-coarse:size-11'

/** Phones show either a list or one opened item. This leads back to the list. */
export const BackToList = (props: ComponentProps<'button'>) => (
  <button type="button" className="-my-1 inline-flex min-h-11 items-center gap-2 font-semibold @3xl:hidden" {...props}><ArrowLeft className="size-[18px]" aria-hidden />{props.children}</button>
)

const control = 'w-full min-w-0 rounded-xl border border-line bg-canvas px-3.5 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-zinc-200 aria-invalid:border-red-400 disabled:opacity-60'
export const Input = ({ className, ...props }: ComponentProps<'input'>) => <input inputMode={props.type === 'number' ? 'decimal' : undefined} className={cn(control, 'h-11', className)} {...props} />
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(control, 'min-h-24 py-3', className)} {...props} />
export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cn('relative block', className)}>
      <select className={cn(control, 'h-11 appearance-none pr-10')} {...props}>{children}</select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
    </span>
  )
}

/** Label above a single control. */
export function Field({ label, hint, error, className, children }: { label: string; hint?: string; error?: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1.5 block text-sm text-red-700">{error}</span> : hint && <span className="mt-1.5 block text-sm text-muted">{hint}</span>}
    </label>
  )
}

export function Pill({ selected, className, ...props }: ComponentProps<'button'> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn('min-h-10 min-w-10 rounded-xl border px-3.5 py-2 text-sm leading-5 font-medium transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 disabled:cursor-not-allowed disabled:opacity-50', selected ? 'border-primary bg-primary text-white' : 'border-line bg-panel hover:bg-hover', className)}
      {...props}
    />
  )
}
/** Switches what a page shows. Scrolls sideways when there are many. */
export function Tabs<T extends string>({ label, items, value, onChange }: { label: string; items: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  const list = useRef<HTMLDivElement>(null)
  // Brings the current tab into the visible part, without moving the page.
  useEffect(() => {
    const tab = list.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (tab) list.current!.scrollLeft = tab.offsetLeft - (list.current!.clientWidth - tab.offsetWidth) / 2
  }, [value])
  return (
    <div ref={list} role="group" aria-label={label} className="relative flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-active/60 p-0.5 max-sm:w-full">
      {items.map((t) => (
        <button
          key={t.id} type="button" aria-pressed={t.id === value} onClick={() => onChange(t.id)}
          className={cn('h-9 shrink-0 grow rounded-[10px] px-3.5 text-sm pointer-coarse:h-11 font-medium whitespace-nowrap -outline-offset-2 transition-colors', t.id === value ? 'bg-panel shadow-sm' : 'text-muted hover:text-ink')}
        >
          {t.label}{t.count !== undefined && <span className="ml-2 text-[13px] text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
/** Pick one. `grid` lines up long options in two columns where they would not fit side by side. */
export function Choice<T extends string>({ label, options, value, onChange, disabled, grid }: { grid?: boolean; label: string; options: readonly (T | { id: T; label: string })[]; value: string; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn('gap-2', grid ? 'grid grid-cols-2 @3xl:flex @3xl:flex-wrap' : 'flex flex-wrap')}>
      {options.map((o) => {
        const { id, label: text } = typeof o === 'string' ? { id: o, label: o } : o
        return <Pill key={id} selected={value === id} disabled={disabled} onClick={() => onChange(id)}>{text}</Pill>
      })}
    </div>
  )
}
/** Pick any number. "None" excludes the others. */
export function Checks({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (o: string) => {
    if (value.includes(o)) return onChange(value.filter((x) => x !== o))
    onChange(o === 'None' ? ['None'] : [...value.filter((x) => x !== 'None'), o])
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => <Pill key={o} selected={value.includes(o)} onClick={() => toggle(o)}>{o}</Pill>)}
    </div>
  )
}

export function Card({ title, action, className, children }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-panel p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg leading-6 font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

const tones = {
  neutral: 'border-line bg-hover text-zinc-700',
  pink: 'border-pink-200 bg-pink-100 text-pink-800',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  red: 'border-red-200 bg-red-50 text-red-800',
}
export type Tone = keyof typeof tones
export const Tag = ({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & { tone?: Tone }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 text-[13px] leading-5 font-medium whitespace-nowrap', tones[tone], className)} {...props} />
)

export const DriverId = ({ children }: { children: ReactNode }) => <span className="font-mono text-[13px] whitespace-nowrap text-muted">{children}</span>

/** `wide` uses two columns where there is room, so labels stay close to their values. */
export function Rows({ rows, wide }: { rows: { label: string; value: ReactNode }[]; wide?: boolean }) {
  return (
    <dl className={cn('-my-2.5 divide-y divide-line text-sm', wide && 'gap-x-12 @5xl:columns-2')}>
      {rows.map((r, i) => (
        <div key={`${r.label}-${i}`} className="flex break-inside-avoid justify-between gap-6 py-2.5">
          <dt className="max-w-[60%] shrink-0 text-muted">{r.label}</dt>
          <dd className="min-w-0 text-right font-medium break-words">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="mb-4 grid size-11 place-items-center rounded-xl border border-line bg-canvas"><Icon className="size-5 text-muted" aria-hidden /></span>
      <h2 className="font-semibold">{title}</h2>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
    </div>
  )
}

export function Stats({ items }: { items: { label: string; value: number }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 @3xl:grid-cols-4">
      {items.map((s) => (
        <div key={s.label} className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
          <p className="text-sm text-muted">{s.label}</p>
          <p className="mt-1 text-3xl font-semibold">{s.value}</p>
        </div>
      ))}
    </div>
  )
}

const overlay = 'fixed inset-0 z-40 bg-black/30'
const box = 'fixed left-1/2 z-50 max-h-[calc(100dvh-2rem)] -translate-x-1/2 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-panel p-5 shadow-xl sm:p-6'
export function Modal({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; children: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content
          // On phones the window sits at the top, clear of the keyboard, which opens on the first tap into a field.
          className={cn(box, 'top-4 w-[min(560px,calc(100vw-2rem))] sm:top-1/2 sm:-translate-y-1/2')}
          onOpenAutoFocus={(e) => {
            if (!window.matchMedia('(pointer: coarse)').matches) return
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
        >
          <Dialog.Title className="pr-10 text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-1 mb-5 text-muted">{description}</Dialog.Description>
          {children}
          <Dialog.Close aria-label="Close" className={cn(iconButton, 'absolute top-3 right-3 text-muted')}><X className="size-[18px]" aria-hidden /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
/** Asks before an action that is hard to undo. */
export function Confirm({ trigger, title, description, action, danger, onConfirm }: { trigger: ReactNode; title: string; description: string; action: string; danger?: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlay} />
        <AlertDialog.Content className={cn(box, 'top-1/2 w-[min(440px,calc(100vw-2rem))] -translate-y-1/2')}>
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-1 mb-5 text-muted">{description}</AlertDialog.Description>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild><Button>Cancel</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{action}</Button></AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
