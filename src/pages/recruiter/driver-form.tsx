import type { DriverPatch } from '@/api/recruiter'
import { Card, Checks, Choice, Input, Pill } from '@/components/ui'
import { emptyPerson, PERSON_FIELDS, profileFieldsFor, typeInfo, type PersonField, type ProfileField } from '@/domain/driver'
import { DRIVER_TYPES, type Person, type Profile } from '@/domain/types'
import { cn } from '@/lib/cn'

const toNumber = (v: string) => (v === '' ? null : Math.max(0, Number(v)))

function Control({ field, name, value, onChange }: { field: PersonField | ProfileField; name: string; value: Person[keyof Person] | Profile[keyof Profile]; onChange: (v: string | number | string[] | null) => void }) {
  if (field.kind === 'choice') return <Choice label={name} options={field.options!} value={value as string} onChange={onChange} />
  if (field.kind === 'checks') return <Checks label={name} options={field.options!} value={value as string[]} onChange={onChange} />
  if (field.kind === 'number') return <Input type="number" min={0} step="any" aria-label={name} placeholder={field.placeholder} value={(value as number | null) ?? ''} onChange={(e) => onChange(toNumber(e.target.value))} />
  return (
    <Input
      type={field.kind === 'state' ? 'text' : field.kind} aria-label={name} placeholder={field.placeholder} value={value as string}
      onChange={(e) => onChange(field.kind === 'state' ? e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) : e.target.value)}
    />
  )
}

/** Groups of buttons cannot sit inside a <label>, so every control carries its own accessible name. */
const FieldBox = ({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) => (
  <div className={cn(wide && 'col-span-full')}><p className="mb-1.5 text-sm font-medium" aria-hidden>{label}</p>{children}</div>
)

export function DriverForm({ value, typeLocked, onChange }: { value: DriverPatch; typeLocked: boolean; onChange: (v: DriverPatch) => void }) {
  const team = !!value.type && typeInfo(value.type).team
  const setPerson = (n: number, patch: Partial<Person>) => onChange({ ...value, people: value.people.map((p, i) => (i === n ? { ...p, ...patch } : p)) })

  const chooseType = (type: DriverPatch['type']) => {
    const count = type && typeInfo(type).team ? 2 : 1
    onChange({ ...value, type, people: Array.from({ length: count }, (_, i) => value.people[i] ?? emptyPerson()) })
  }

  return (
    <>
      <Card title="Driver type">
        <div role="group" aria-label="Driver type" className="flex flex-wrap gap-2">
          {DRIVER_TYPES.map((t) => <Pill key={t.id} selected={value.type === t.id} disabled={typeLocked} onClick={() => chooseType(t.id)}>{t.label}</Pill>)}
        </div>
      </Card>
      {value.people.map((p, n) => (
        <Card key={n} title={team ? `Driver ${n + 1}` : 'Driver'}>
          <div className="grid gap-5 @lg:grid-cols-2 @7xl:grid-cols-3">
            {PERSON_FIELDS.map((f) => {
              const name = team ? `${f.label}, driver ${n + 1}` : f.label
              return (
                <FieldBox key={f.key} label={f.label}>
                  {f.kind === 'experience' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Input type="number" min={0} aria-label={`${name}, years`} placeholder="Years" value={p.expYears ?? ''} onChange={(e) => setPerson(n, { expYears: toNumber(e.target.value) })} />
                      <Input type="number" min={0} max={11} aria-label={`${name}, months`} placeholder="Months" value={p.expMonths ?? ''} onChange={(e) => setPerson(n, { expMonths: toNumber(e.target.value) })} />
                    </div>
                  ) : <Control field={f} name={name} value={p[f.key]} onChange={(v) => setPerson(n, { [f.key]: v })} />}
                </FieldBox>
              )
            })}
          </div>
        </Card>
      ))}
      {value.type && (
        <Card title="Work and pay">
          <div className="grid gap-5 @lg:grid-cols-2 @7xl:grid-cols-3">
            {profileFieldsFor(value.type).map((f) => (
              <FieldBox key={f.key} label={f.label} wide={f.wide}>
                <Control field={f} name={f.label} value={value.profile[f.key]} onChange={(v) => onChange({ ...value, profile: { ...value.profile, [f.key]: v } })} />
              </FieldBox>
            ))}
          </div>
        </Card>
      )}
    </>
  )
}

