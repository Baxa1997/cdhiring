import { useState } from 'react'
import { toast } from 'sonner'
import { addPerson, removePerson, type Company } from '@/api/admin'
import { useAction } from '@/api/hooks'
import { Button, Card, Confirm, Input, Tag } from '@/components/ui'
import { useSession } from '@/layout/session'

/** Who can work for a company. Everybody in it has the same rights. */
export function People({ company: c }: { company: Company }) {
  const self = useSession().data?.user.email
  const [email, setEmail] = useState('')
  const add = useAction(addPerson, (joined, input) => {
    setEmail('')
    toast.success(joined ? `${input.email} can work for ${c.name} now.` : `${input.email} joins ${c.name} after signing up.`)
  })
  const remove = useAction(removePerson)
  return (
    <Card title="People">
      <p className="-mt-3 mb-4 text-sm text-muted">Everyone here sees and changes everything in this company.</p>
      {c.people.length > 0 && (
        <ul className="mb-5 divide-y divide-line">
          {c.people.map((p) => (
            <li key={p.email} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
              <span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2 font-medium break-words">{p.name ?? p.email}{!p.name && <Tag tone="amber">No account yet</Tag>}</span>{p.name && <span className="block text-sm wrap-anywhere text-muted">{p.email}</span>}</span>
              {p.email !== self && (
                <Confirm
                  trigger={<Button size="sm" disabled={remove.isPending} aria-label={`Remove ${p.email}`}>Remove</Button>} title={`Remove ${p.name ?? p.email}?`} action="Remove" danger
                  description={`They can no longer open ${c.name}. Their notes and changes stay.`} onConfirm={() => remove.mutate({ id: c.id, email: p.email })}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); add.mutate({ id: c.id, email: email.trim() }) }}>
        <div className="flex flex-wrap gap-2">
          <Input type="email" required autoComplete="off" className="max-w-sm flex-1 basis-52" aria-label="Email of the colleague" placeholder="colleague@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" disabled={!email.trim()} busy={add.isPending}>Add person</Button>
        </div>
        <p className="mt-2 text-sm text-muted">No email is sent. Ask them to sign up with this address and to choose “Join my company”.</p>
      </form>
    </Card>
  )
}
