import { cn } from '@/lib/cn'

export type Variant = 'primary' | 'outline' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:bg-zinc-700',
  outline: 'border border-line bg-panel hover:bg-hover',
  ghost: 'hover:bg-hover',
  danger: 'border border-red-200 bg-panel text-red-700 hover:bg-red-50',
}
/** The look of a button, for links that need it. */
export const buttonClass = (variant: Variant = 'outline', size: 'sm' | 'md' = 'md') => cn(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50',
  size === 'sm' ? 'h-9 px-3 text-sm pointer-coarse:h-11' : 'h-11 px-5',
  variants[variant],
)

/** A square button that holds only an icon. */
export const iconButton = 'grid size-9 shrink-0 place-items-center rounded-lg hover:bg-hover pointer-coarse:size-11'

/** A dropdown menu and its entries. */
export const menu = 'z-50 max-h-[70dvh] w-64 overflow-y-auto rounded-xl border border-line bg-panel p-1.5 shadow-lg'
export const menuItem = 'flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none data-highlighted:bg-hover pointer-coarse:min-h-11'
