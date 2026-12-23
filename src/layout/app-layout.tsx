import { ArrowLeft, ChevronsRight, Info, Menu, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import { isDemo } from '@/api/client'
import { iconButton } from '@/components/styles'
import { cn } from '@/lib/cn'
import { Sidebar } from './sidebar'

const COLLAPSED_KEY = 'cdlhiring.sidebar-collapsed'
const Layout = createContext({ openMenu: () => {}, collapsed: false, expand: () => {} })

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true')
  const [peek, setPeek] = useState(false)
  const sidebar = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // Below `lg` the document scrolls, so the browser can hide its bars and return to the old position on "back".
  const { key } = useLocation()
  const navigation = useNavigationType()
  useEffect(() => { if (navigation === 'PUSH') window.scrollTo(0, 0) }, [key, navigation])

  const collapse = (next: boolean) => {
    localStorage.setItem(COLLAPSED_KEY, String(next))
    setCollapsed(next)
    setPeek(false)
    // The button that was pressed is gone now. Its counterpart takes the focus.
    requestAnimationFrame(() => (next ? panel : sidebar).current?.querySelector<HTMLElement>('[data-sidebar-toggle]')?.focus())
  }

  // A sidebar that slid out goes away once the pointer has left it and its menus are closed.
  useEffect(() => {
    if (!peek) return
    let timer = 0
    const onMove = (e: PointerEvent) => {
      const stay = sidebar.current?.contains(e.target as Node) || sidebar.current?.querySelector('[data-state=open]')
      if (stay) {
        window.clearTimeout(timer)
        timer = 0
      } else timer ||= window.setTimeout(() => setPeek(false), 200)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !sidebar.current?.querySelector('[data-state=open]') && setPeek(false)
    document.addEventListener('pointermove', onMove)
    document.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('keydown', onKey)
    }
  }, [peek])

  return (
    <Layout value={{ openMenu: () => setOpen(true), collapsed, expand: () => collapse(false) }}>
      <div className="relative flex pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:h-dvh lg:overflow-hidden">
        {collapsed && <div data-sidebar-edge className="absolute inset-y-0 left-0 z-20 hidden w-3 lg:block" onPointerEnter={(e) => e.pointerType === 'mouse' && setPeek(true)} />}
        <aside
          ref={sidebar}
          className={cn(
            'hidden lg:block',
            !collapsed ? 'w-[295px] shrink-0' : cn(
              'absolute inset-y-2.5 left-2.5 z-30 w-[275px] rounded-2xl border border-line bg-canvas shadow-xl transition-[translate,visibility] duration-150 motion-reduce:transition-none',
              !peek && 'invisible -translate-x-[calc(100%+1.25rem)]',
            ),
          )}
        >
          <Sidebar floating={collapsed} onToggle={() => collapse(!collapsed)} />
        </aside>
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30 lg:hidden" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-[calc(295px+env(safe-area-inset-left))] max-w-[85vw] bg-canvas pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] shadow-xl lg:hidden">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <Sidebar onNavigate={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div ref={panel} className={cn('flex min-h-dvh min-w-0 flex-1 flex-col lg:min-h-0 lg:gap-2.5 lg:py-2.5 lg:pr-2', collapsed && 'lg:pl-2.5')}>
          {isDemo && <DemoNote />}
          <div className="flex min-h-0 flex-1 flex-col"><Outlet /></div>
        </div>
      </div>
    </Layout>
  )
}

const DEMO_NOTE_KEY = 'cdlhiring.demo-note-closed'
/** Returns with every visit, because real driver details must not end up in the demo. */
function DemoNote() {
  const [closed, setClosed] = useState(() => sessionStorage.getItem(DEMO_NOTE_KEY) === 'true')
  if (closed) return null
  return (
    <div className="m-2 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 py-1.5 pr-2 pl-4 text-sm text-indigo-800 max-lg:py-0.5 max-lg:pr-0.5 lg:m-0">
      <Info className="size-[18px] shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="sm:hidden">Demo. Do not enter real driver details.</span>
        <span className="max-sm:hidden">Demo with sample data. Changes stay in this browser, so do not enter real driver details.</span>
      </p>
      <button type="button" aria-label="Close note" onClick={() => { sessionStorage.setItem(DEMO_NOTE_KEY, 'true'); setClosed(true) }} className={cn(iconButton, 'hover:bg-indigo-100')}><X className="size-4" /></button>
    </div>
  )
}

/**
 * The white-topped panel every screen sits in. Content uses the full width, so layouts
 * inside follow the panel (`@5xl:`) and not the window: the sidebar can be closed.
 * `back` takes the place of the menu button on small screens, `meta` goes under the title there.
 */
export function Page({ title, meta, actions, back, narrow, children }: { title: string; meta?: ReactNode; actions?: ReactNode; back?: () => void; narrow?: boolean; children: ReactNode }) {
  const { openMenu, collapsed, expand } = use(Layout)
  return (
    <main className="@container flex min-w-0 flex-1 flex-col border-line bg-canvas lg:min-h-0 lg:overflow-hidden lg:rounded-2xl lg:border">
      <header className="z-20 flex min-h-16 shrink-0 items-center gap-2 border-b border-line bg-panel px-4 py-2.5 max-lg:tall:sticky max-lg:tall:top-0 lg:gap-3">
        {!back && <button type="button" aria-label="Open menu" onClick={openMenu} className={cn(iconButton, '-ml-2 text-muted lg:hidden')}><Menu className="size-5" /></button>}
        {collapsed && <button type="button" data-sidebar-toggle aria-label="Expand sidebar" onClick={expand} className={cn(iconButton, 'text-muted max-lg:hidden')}><ChevronsRight className="size-[18px]" /></button>}
        {back && <button type="button" aria-label="Back" onClick={back} className={cn(iconButton, 'max-lg:-ml-2')}><ArrowLeft className="size-[18px]" /></button>}
        <div className="min-w-0 flex-1 items-center justify-between gap-3 sm:flex">
          <h1 className="min-w-0 text-lg leading-6 font-semibold break-words sm:truncate">{title}</h1>
          {meta && <div className="flex shrink-0 flex-wrap items-center gap-x-2 max-sm:mt-0.5">{meta}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className="flex-1 lg:overflow-y-auto">
        <div className={cn('space-y-4 p-4 sm:space-y-5 lg:p-5', narrow && 'mx-auto max-w-[720px]')}>{children}</div>
      </div>
    </main>
  )
}

/** A strip directly under the page header, for tabs and search. Goes first inside a page. */
export const Toolbar = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn('-mx-4 -mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 lg:-mx-5 lg:-mt-5 lg:px-5', className)}>{children}</div>
)

/** Stays in view at the bottom while the page scrolls. Goes last inside a page. */
export const ActionBar = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div
    className={cn(
      'sticky bottom-0 z-10 flex items-center justify-end gap-3 border-line bg-panel',
      'max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:px-4 max-lg:pt-3 max-lg:pb-[calc(0.75rem+env(safe-area-inset-bottom))]',
      'lg:rounded-2xl lg:border lg:p-3 lg:pl-5 lg:shadow-lg',
      className,
    )}
  >
    {children}
  </div>
)
