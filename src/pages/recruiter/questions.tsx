import { useState } from 'react'
import { toast } from 'sonner'
import { useAction } from '@/api/hooks'
import { answerQuestion, type DriverQuestion } from '@/api/recruiter'
import { Button, Card, Tag, Textarea } from '@/components/ui'
import { formatTime } from '@/lib/date'
import { useNoteDraft } from '@/lib/drafts'

const SHOWN = 2

/** What carriers want to know before they ask for the contact details. The open ones are on top. */
export function Questions({ list }: { list: DriverQuestion[] }) {
  const [all, setAll] = useState(false)
  const open = list.filter((q) => !q.answer).length
  const shown = all ? list : list.slice(0, Math.max(SHOWN, open))
  return (
    <Card title="Questions from carriers">
      <p className="-mt-3 mb-4 text-sm text-muted">Ask the driver, then answer here. Names, phone numbers and emails are taken out of your answer.</p>
      <ul className="divide-y divide-line">{shown.map((q) => <Item key={q.id} question={q} />)}</ul>
      {shown.length < list.length && <Button size="sm" variant="ghost" className="mt-3 w-full" onClick={() => setAll(true)}>Show all {list.length}</Button>}
    </Card>
  )
}

function Item({ question: q }: { question: DriverQuestion }) {
  // Kept in this tab: the recruiter may leave for the dialer before answering.
  const [draft, setDraft] = useNoteDraft(q.id)
  const [editing, setEditing] = useState(false)
  const send = useAction(answerQuestion, () => { setDraft(''); setEditing(false); toast.success(`Answer sent to ${q.carrierName}.`) })
  const text = draft.trim()
  return (
    <li className="py-4 text-sm first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3"><p className="min-w-0 text-base font-semibold break-words">{q.carrierName}</p>{!q.answer && <Tag tone="amber">Waiting for you</Tag>}</div>
      <p className="text-muted">{q.offerTitle} · {formatTime(q.askedAt)}</p>
      <p className="mt-2 break-words whitespace-pre-line">{q.question}</p>
      {q.answer && !editing ? (
        <div className="mt-2 flex items-start justify-between gap-3 rounded-xl bg-canvas p-3">
          <p className="min-w-0 break-words whitespace-pre-line">{q.answer}</p>
          <Button size="sm" variant="ghost" className="-my-1.5 -mr-1.5 h-8 shrink-0 px-2 text-[13px] text-muted pointer-coarse:min-w-11" aria-label={`Edit answer to ${q.carrierName}`} onClick={() => { setDraft(q.answer!); setEditing(true) }}>Edit</Button>
        </div>
      ) : (
        <form className="mt-3" onSubmit={(e) => { e.preventDefault(); send.mutate({ id: q.id, answer: text }) }}>
          <Textarea autoFocus={editing} className="min-h-18" aria-label={`Answer to ${q.carrierName}`} placeholder="Your answer" maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="primary" disabled={!text || text === q.answer} busy={send.isPending}>Send answer</Button>
            {editing && <Button size="sm" onClick={() => { setDraft(''); setEditing(false) }}>Cancel</Button>}
          </div>
        </form>
      )}
    </li>
  )
}
