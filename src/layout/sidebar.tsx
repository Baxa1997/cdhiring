import { useQuery } from '@tanstack/react-query'
import {
  BookUser, Building2, ChevronsLeft, ChevronsRight, ChevronsUpDown, ClipboardList, FileCheck2, Handshake, House, Kanban, LogOut, Megaphone, Settings, ShieldCheck, Sparkles, Truck, UserCog, type LucideIcon,
} from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { NavLink } from 'react-router'
import { getCarrierSummary } from '@/api/carrier'
import { listCarriers, listDrivers } from '@/api/recruiter'
import { iconButton, menu, menuItem } from '@/components/styles'
import { Tag } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useWaiting } from '@/pages/admin/queries'
import { useMe, useSessionActions } from './session'

interface Item { to: string; label: string; icon: LucideIcon; badge?: string }

function useRecruiterNav(enabled: boolean): { items: Item[]; status: string } {
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: listDrivers, enabled }).data ?? []
  const carriers = useQuery({ queryKey: ['carriers'], queryFn: listCarriers, enabled }).data ?? []
  const waiting = drivers.reduce((n, d) => n + d.interested + d.questions, 0)
  const dedicated = carriers.filter((c) => c.partnership === 'active').length
  return {
    status: dedicated ? `${dedicated} dedicated carrier${dedicated > 1 ? 's' : ''}` : 'No dedicated carriers',
    items: [
      { to: '/', label: 'Home', icon: House },
      { to: '/leads', label: 'Leads', icon: ClipboardList },
      { to: '/open-to-work', label: 'Open to work', icon: Megaphone, badge: waiting ? `${waiting} new` : undefined },
      { to: '/submissions', label: 'Submissions', icon: Kanban },
      { to: '/placements', label: 'Placements', icon: FileCheck2 },
      { to: '/carriers', label: 'Carriers', icon: Building2 },
    ],
  }
}
function useCarrierNav(enabled: boolean): { items: Item[]; status: string } {
  const s = useQuery({ queryKey: ['carrier-summary'], queryFn: getCarrierSummary, enabled }).data
  const matches = s ? s.newMatches + s.newAnswers : 0
  return {
    status: s?.openPositions ? `${s.openPositions} open position${s.openPositions > 1 ? 's' : ''}` : 'No open positions',
    items: [
      { to: '/', label: 'Home', icon: House },
      { to: '/matches', label: 'Matches', icon: Sparkles, badge: matches ? `${matches} new` : undefined },
      { to: '/offers', label: 'Offers', icon: BookUser },
      { to: '/pipeline', label: 'Hiring pipeline', icon: Kanban },
      { to: '/partners', label: 'Recruiters', icon: Handshake, badge: s?.partnerRequests ? `${s.partnerRequests} new` : undefined },
      { to: '/privacy', label: 'Privacy and log', icon: ShieldCheck },
    ],
  }
}

/** `floating` is the version that slides out over the page while the sidebar is collapsed. */
export function Sidebar({ floating, onToggle, onNavigate }: { floating?: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const { user, workspace, workspaces } = useMe()
  const { switchTo, signOut } = useSessionActions()
  const isRecruiter = workspace.kind === 'recruiter'
  const recruiter = useRecruiterNav(isRecruiter)
  const carrier = useCarrierNav(!isRecruiter)
  const { items, status } = isRecruiter ? recruiter : carrier
  const waiting = useWaiting(user.admin)

  const link = ({ to, label, icon: Icon, badge }: Item) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      onClick={onNavigate}
      className={({ isActive }) => cn('flex h-10 items-center gap-3.5 rounded-xl px-4 pointer-coarse:h-11 font-medium transition-colors', isActive ? 'bg-active text-ink' : 'text-muted hover:bg-hover')}
    >
      <Icon className="size-[19px] shrink-0" strokeWidth={1.8} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && <Tag tone="pink">{badge}</Tag>}
    </NavLink>
  )

  return (
    <div className={cn('flex h-full flex-col', floating ? 'px-2.5 pt-2.5' : 'px-5 pt-5')}>
      <div className="flex items-center justify-between gap-1">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="flex h-11 min-w-0 items-center gap-2.5 rounded-xl px-2 font-semibold hover:bg-hover">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-active text-sm font-bold" aria-hidden>{user.name[0]?.toUpperCase()}</span>
            <span className="truncate">{user.name}</span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-muted" aria-hidden />
            <span className="sr-only">Account menu</span>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="start" sideOffset={4} className={menu}>
              <p className="truncate px-2.5 py-2 text-sm text-muted">{user.email}</p>
              <DropdownMenu.Item className={menuItem} onSelect={() => signOut.mutate(undefined)}><LogOut className="size-4" aria-hidden />Sign out</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        {onToggle && (
          <button type="button" data-sidebar-toggle aria-label={floating ? 'Keep sidebar open' : 'Collapse sidebar'} onClick={onToggle} className={cn(iconButton, 'text-muted')}>
            {floating ? <ChevronsRight className="size-[18px]" /> : <ChevronsLeft className="size-[18px]" />}
          </button>
        )}
      </div>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="mt-2.5 flex h-10 shrink-0 pointer-coarse:h-11 items-center gap-3 rounded-xl border border-line bg-panel px-4 text-sm font-medium hover:bg-hover">
          <Truck className="size-[18px] shrink-0 text-muted" strokeWidth={1.8} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-left">{workspace.name}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted" aria-hidden />
          <span className="sr-only">Switch workspace</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="start" sideOffset={4} className={menu}>
            {(['recruiter', 'carrier'] as const).map((kind) => {
              const group = workspaces.filter((w) => w.kind === kind)
              return group.length > 0 && (
                <DropdownMenu.RadioGroup key={kind} value={workspace.id} onValueChange={(id) => switchTo.mutate(id)}>
                  <DropdownMenu.Label className="px-2.5 pt-2 pb-1 text-[13px] text-muted">{kind === 'recruiter' ? 'Recruiter' : 'Carrier'}</DropdownMenu.Label>
                  {group.map((w) => (
                    <DropdownMenu.RadioItem key={w.id} value={w.id} className={cn(menuItem, 'data-[state=checked]:font-semibold')}>
                      <span className="min-w-0 flex-1 truncate">{w.name}</span>
                      <DropdownMenu.ItemIndicator>✓</DropdownMenu.ItemIndicator>
                    </DropdownMenu.RadioItem>
                  ))}
                </DropdownMenu.RadioGroup>
              )
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <nav aria-label="Main" className="mt-2.5 flex-1 overflow-y-auto">
        {items.map(link)}
        <hr className="my-4 border-line" />
        {link({ to: '/settings', label: 'Settings', icon: Settings })}
        {user.admin && link({ to: '/admin', label: 'Admin', icon: UserCog, badge: waiting ? `${waiting} new` : undefined })}
      </nav>

      <div className="-mx-2.5 border-t border-line px-3.5 py-4">
        <p className="truncate text-sm font-medium">{workspace.name}</p>
        <p className="mt-0.5 text-[13px] text-muted">{status}</p>
      </div>
    </div>
  )
}
