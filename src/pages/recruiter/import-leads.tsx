import { FileSpreadsheet } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import { importDrivers } from '@/api/recruiter'
import { Button, Field, Textarea } from '@/components/ui'
import { parseFile, parseText, type LeadRow } from '@/lib/import'

/** Paste cells or choose a file. Used on the first-run screen and in the import dialog. */
export function ImportLeads({ onDone, onSkip, skipLabel }: { onDone: () => void; onSkip: () => void; skipLabel: string }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const run = useAction(importDrivers, ({ added, skipped }) => {
    toast.success(`Added ${added} driver${added === 1 ? '' : 's'}.${skipped ? ` Skipped ${skipped}: missing name or phone, or already in your database.` : ''}`)
    onDone()
  })
  const start = async (read: () => LeadRow[] | Promise<LeadRow[]>) => {
    setError('')
    try {
      run.mutate(await read())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be read.')
    }
  }
  return (
    <div className="space-y-5">
      <Field label="Paste cells from any sheet, header row first" hint="Name and phone are required. Other columns are kept with the driver." error={error}>
        <Textarea
          className="min-h-52"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Driver name, Phone, Email, State\nPat Lee, (713) 555-0101, pat@example.com, TX'}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!text.trim()} busy={run.isPending} onClick={() => void start(() => parseText(text))}>Import drivers</Button>
        <Button onClick={() => file.current?.click()}><FileSpreadsheet className="size-4" aria-hidden />Choose CSV or XLSX</Button>
        <input
          ref={file} type="file" accept=".csv,.xlsx" className="hidden" aria-label="Lead file"
          onChange={(e) => {
            const chosen = e.target.files?.[0]
            e.target.value = ''
            if (chosen) void start(() => parseFile(chosen))
          }}
        />
        <Button variant="ghost" onClick={onSkip}>{skipLabel}</Button>
      </div>
    </div>
  )
}
