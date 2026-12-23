import { useState } from 'react'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import { addNote, editNote, type CallEntry } from '@/api/recruiter'
import { QueryView } from '@/components/query-view'
import { Button, Card, Tag, Textarea } from '@/components/ui'
import { STATUS_LABEL } from '@/domain/types'
import { formatTime } from '@/lib/date'
import { useCalls } from './queries'

const MAX_LENGTH = 2000
const SHOWN = 5

/** Notes from calls, and every call that did not work out. The newest is on top. */
export function Calls({ driverId, draft, onDraft, className }: { driverId: string; draft: string; onDraft: (note: string) => void; className?: string }) {
  const calls = useCalls(driverId)
  const [all, setAll] = useState(false)
  const add = useAction(addNote, () => { onDraft(''); toast.success('Note saved.') })
  return (
    <Card title="Calls and notes" className={className}>
      <p className="-mt-3 mb-4 text-sm text-muted">Only your company sees these. Carriers never do.</p>
      <form onSubmit={(e) => { e.preventDefault(); add.mutate({ driverId, note: draft.trim() }) }}>
        <Textarea className="min-h-18" aria-label="New note" placeholder="What did the driver say?" maxLength={MAX_LENGTH} value={draft} onChange={(e) => onDraft(e.target.value)} />
        <Button type="submit" size="sm" variant="primary" className="mt-2" disabled={!draft.trim()} busy={add.isPending}>Save note</Button>
      </form>
      <div className="mt-5 border-t border-line pt-4">
        <QueryView query={calls}>
          {(list) => list.length ? (
            <>
              <ul aria-label="Call history" className="divide-y divide-line">{(all ? list : list.slice(0, SHOWN)).map((c) => <Entry key={c.id} call={c} />)}</ul>
              {!all && list.length > SHOWN && <Button size="sm" variant="ghost" className="mt-3 w-full" onClick={() => setAll(true)}>Show all {list.length}</Button>}
            </>
          ) : <p className="text-sm text-muted">No calls or notes yet.</p>}
        </QueryView>
      </div>
    </Card>
  )
}

function Entry({ call: c }: { call: CallEntry }) {
  const [text, setText] = useState<string | null>(null)
  const save = useAction(editNote, () => setText(null))
  const editing = text !== null
  return (
    <li className="py-3 text-sm first:pt-0 last:pb-0">
      <div className="flex min-h-7 items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] break-words text-muted">{formatTime(c.at)} · {c.author ?? 'Former colleague'}</p>
        {c.outcome && <Tag>{STATUS_LABEL[c.outcome]}</Tag>}
        {c.mine && !editing && (
          <Button size="sm" variant="ghost" className="-my-2 -mr-2 h-8 px-2 text-[13px] text-muted pointer-coarse:min-w-11" aria-label={`${c.note ? 'Edit' : 'Add'} note, ${formatTime(c.at)}`} onClick={() => setText(c.note)}>{c.note ? 'Edit' : 'Add note'}</Button>
        )}
      </div>
      {editing ? (
        <form className="mt-1.5" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: c.id, note: text.trim() }) }}>
          <Textarea autoFocus aria-label="Edit note" maxLength={MAX_LENGTH} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="primary" disabled={!text.trim() || text.trim() === c.note} busy={save.isPending}>Save</Button>
            <Button size="sm" onClick={() => setText(null)}>Cancel</Button>
            {c.note && <Button size="sm" variant="danger" className="ml-auto" disabled={save.isPending} onClick={() => save.mutate({ id: c.id, note: '' })}>Delete note</Button>}
          </div>
        </form>
      ) : c.note && <p className="mt-0.5 break-words whitespace-pre-line">{c.note}</p>}
    </li>
  )
}
