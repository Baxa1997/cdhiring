import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { COMPANY_STAGES, OWNER_STAGES, typeInfo } from '@/domain/driver'
import type { Application, DriverType } from '@/domain/types'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/date'
import { Button, Card, DriverId, Tag } from './ui'

export interface KanbanItem {
  application: Application
  type: DriverType
  id: string
  title: string
  subtitle: string
  body?: ReactNode
  actions?: ReactNode
}
interface Props {
  items: KanbanItem[]
  onMove: (driverId: string, stage: number) => void
}

/** The hiring board both sides share. Cards move by drag and drop or with the arrow buttons. */
export function HiringBoards({ items, onMove }: Props) {
  const groups = [
    { title: 'Company drivers', stages: COMPANY_STAGES, items: items.filter((i) => !typeInfo(i.type).owner) },
    { title: 'Owner operators', stages: OWNER_STAGES, items: items.filter((i) => typeInfo(i.type).owner) },
  ]
  return groups.map((g) => g.items.length > 0 && <Board key={g.title} {...g} onMove={onMove} />)
}

function Board({ title, stages, items, onMove }: Props & { title: string; stages: string[] }) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  return (
    <Card title={title} action={<Tag>{items.length}</Tag>}>
      <div className="-mx-5 overflow-x-auto px-5">
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(208px, 1fr))` }}>
          {stages.map((stage, s) => {
            const cards = items.filter((i) => i.application.stage === s)
            return (
              <section
                key={stage}
                aria-label={stage}
                className={cn('min-h-36 rounded-xl border border-line bg-canvas p-2.5', dragging && over === s && 'border-zinc-400 bg-hover')}
                onDragOver={(e) => { if (dragging) { e.preventDefault(); setOver(s) } }}
                onDrop={(e) => { e.preventDefault(); if (dragging) onMove(dragging, s); setDragging(null); setOver(null) }}
              >
                <h3 className="mb-2.5 flex items-center justify-between gap-2 px-1 text-sm font-medium text-muted">{stage}<span>{cards.length}</span></h3>
                <div className="space-y-2.5">
                  {cards.map((c) => (
                    <article
                      key={c.id}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); setDragging(c.id) }}
                      onDragEnd={() => { setDragging(null); setOver(null) }}
                      className="cursor-grab rounded-xl border border-line bg-panel p-3 text-sm"
                    >
                      <p className="font-semibold">{c.title}</p>
                      <DriverId>{c.id}</DriverId>
                      <p className="mt-1 text-muted">{c.subtitle}</p>
                      {c.body}
                      {c.application.hiredOn
                        ? <Tag tone="green" className="mt-2">Hired {formatDay(c.application.hiredOn)}</Tag>
                        : <p className="mt-1 text-[13px] text-muted">Updated by {c.application.updatedBy}</p>}
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <Button size="sm" className="w-9 px-0" disabled={s === 0} aria-label={`Move ${c.title} back`} onClick={() => onMove(c.id, s - 1)}><ChevronLeft className="size-4" /></Button>
                        <Button size="sm" className="w-9 px-0" disabled={s === stages.length - 1} aria-label={`Move ${c.title} forward`} onClick={() => onMove(c.id, s + 1)}><ChevronRight className="size-4" /></Button>
                        {c.actions}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </Card>
  )
}
