import { Phone } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { dialLink } from '@/lib/phone'
import { buttonClass, menu, menuItem } from './styles'

/** A phone number that calls when it is tapped. Stays plain text when it cannot be dialed. */
export function PhoneLink({ phone }: { phone: string }) {
  const link = dialLink(phone)
  if (!link) return <span className="break-words">{phone || '—'}</span>
  return (
    // Sits above links that cover a whole row. The padding makes room for a finger.
    <a href={link} draggable={false} aria-label={`Call ${phone}`} className="relative z-1 inline-flex items-baseline gap-1.5 whitespace-nowrap underline-offset-4 hover:underline pointer-coarse:-my-3 pointer-coarse:py-3">
      <Phone className="size-3.5 shrink-0 self-center text-muted" aria-hidden />{phone}
    </a>
  )
}

/** Calls the driver. A team gets a menu to choose who. */
export function CallButton({ people }: { people: { name: string; phone: string }[] }) {
  const numbers = people.flatMap(({ name, phone }) => {
    const link = dialLink(phone)
    return link ? [{ name, phone, link }] : []
  })
  if (!numbers.length) return null
  const look = buttonClass('outline', 'sm')
  const label = <><Phone className="size-4" aria-hidden />Call</>
  if (numbers.length === 1) return <a href={numbers[0].link} className={look}>{label}</a>
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={look}>{label}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className={menu}>
          {numbers.map((n) => (
            <DropdownMenu.Item key={n.link} asChild className={menuItem}>
              <a href={n.link}><Phone className="size-4 shrink-0 text-muted" aria-hidden /><span className="min-w-0"><span className="block truncate font-medium">{n.name || 'Unnamed driver'}</span><span className="block text-muted">{n.phone}</span></span></a>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
