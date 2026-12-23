import { Menu } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { createContext, use, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router'
import { isDemo } from '@/api/client'
import { cn } from '@/lib/cn'
import { Sidebar } from './sidebar'

const OpenMenu = createContext(() => {})

export function AppLayout() {
  const [open, setOpen] = useState(false)
  return (
    <OpenMenu value={() => setOpen(true)}>
      <div className="flex h-dvh flex-col">
      {isDemo && <p className="shrink-0 border-b border-line bg-panel px-4 py-1.5 text-center text-xs text-muted">Demo with sample data. Changes stay in this browser, so do not enter real driver details.</p>}
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[295px] shrink-0 lg:block"><Sidebar /></aside>
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30 lg:hidden" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-[295px] max-w-[85vw] bg-canvas shadow-xl lg:hidden">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <Sidebar onNavigate={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="min-w-0 flex-1 lg:py-2.5 lg:pr-2"><Outlet /></div>
      </div>
      </div>
    </OpenMenu>
  )
}

/** The white-topped panel every screen sits in. */
export function Page({ title, actions, narrow, children }: { title: ReactNode; actions?: ReactNode; narrow?: boolean; children: ReactNode }) {
  const openMenu = use(OpenMenu)
  return (
    <main className="flex h-full flex-col overflow-hidden border-line bg-canvas lg:rounded-2xl lg:border">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-panel px-3.5 py-2.5">
        <button type="button" aria-label="Open menu" onClick={openMenu} className="grid size-9 place-items-center rounded-lg hover:bg-hover lg:hidden"><Menu className="size-5" /></button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className={cn('mx-auto space-y-5 px-4 py-6 lg:px-8 lg:py-10', narrow ? 'max-w-[964px]' : 'max-w-[1400px]')}>{children}</div>
      </div>
    </main>
  )
}
