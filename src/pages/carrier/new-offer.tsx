import { useState } from 'react'
import { createOffer } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { Button, Choice, Field, Input } from '@/components/ui'
import { DRIVER_TYPES, type DriverType } from '@/domain/types'

export function NewOffer({ onCreated }: { onCreated: (id: string) => void }) {
  const [title, setTitle] = useState('')
  const [type, setType] = useState<DriverType>('company_solo')
  const create = useAction(createOffer, onCreated)
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); create.mutate({ title: title.trim(), type }) }}>
      <Field label="Offer title"><Input required placeholder="e.g. Regional reefer, South" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div><p className="mb-1.5 text-sm font-medium">Driver type</p><Choice grid label="Driver type" options={DRIVER_TYPES} value={type} onChange={setType} /></div>
      <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={!title.trim()} busy={create.isPending}>Create offer</Button>
    </form>
  )
}
