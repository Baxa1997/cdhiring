import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { askQuestion, readAnswers, type MatchQuestion } from '@/api/carrier'
import { useAction } from '@/api/hooks'
import { Button, Card, Field, Modal, Tag, Textarea } from '@/components/ui'
import { formatTime } from '@/lib/date'

export function AskButton({ driverId, offerId, className }: { driverId: string; offerId: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const ask = useAction(askQuestion, () => { setOpen(false); setText(''); toast.success('Question sent to the recruiter.') })
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>Ask for more info</Button>
      <Modal open={open} onOpenChange={setOpen} title="Ask for more info" description="The recruiter checks with the driver and answers here. Name, phone and email stay locked.">
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); ask.mutate({ driverId, offerId, question: text.trim() }) }}>
          <Field label="Your question"><Textarea maxLength={500} placeholder="e.g. Is this driver fine with the Northeast in winter?" value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!text.trim()} busy={ask.isPending}>Send question</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

export function MatchQuestions({ driverId, list, className }: { driverId: string; list: MatchQuestion[]; className?: string }) {
  const { mutate: read } = useAction(readAnswers, undefined, { quiet: true })
  const fresh = list.some((q) => q.fresh)
  useEffect(() => { if (fresh) read(driverId) }, [fresh, driverId, read])
  return (
    <Card title="Your questions" className={className}>
      <ul className="divide-y divide-line text-sm">
        {list.map((q) => (
          <li key={q.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3 text-[13px] text-muted">{formatTime(q.askedAt)}{!q.answer && <Tag tone="amber">No answer yet</Tag>}</div>
            <p className="mt-0.5 font-medium break-words whitespace-pre-line">{q.question}</p>
            {q.answer && <p className="mt-1 break-words whitespace-pre-line">{q.answer}</p>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
