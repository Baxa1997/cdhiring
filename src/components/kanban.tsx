import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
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
  /** The stage can no longer be changed here. */
  locked?: boolean
}
interface Props {
  items: KanbanItem[]
  onMove: (driverId: string, stage: number) => void
}

export const MoveHint = () => <><span className="pointer-coarse:hidden">Drag a card or use its arrows.</span><span className="hidden pointer-coarse:inline">Move a card with its arrows.</span></>

/** The hiring board both sides share. Stages are columns where there is room, otherwise they go below each other. */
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
      <div className="-mx-4 px-4 sm:-mx-5 sm:px-5 @5xl:overflow-x-auto">
        <div className="grid gap-2 @5xl:grid-cols-[repeat(var(--stages),minmax(208px,1fr))] @5xl:gap-3" style={{ '--stages': stages.length } as CSSProperties}>
          {stages.map((stage, s) => {
            const cards = items.filter((i) => i.application.stage === s)
            return (
              <section
                key={stage}
                aria-label={stage}
                className={cn('rounded-xl border border-line bg-canvas p-2.5 @5xl:min-h-36', dragging && over === s && 'border-zinc-400 bg-hover')}
                onDragOver={(e) => { if (dragging) { e.preventDefault(); setOver(s) } }}
                onDrop={(e) => { e.preventDefault(); if (dragging) onMove(dragging, s); setDragging(null); setOver(null) }}
              >
                <h3 className={cn('flex items-center justify-between gap-2 px-1 text-sm font-medium text-muted', cards.length && 'mb-2.5')}>{stage}<span>{cards.length}</span></h3>
                <div className="grid items-start gap-2.5 @2xl:grid-cols-2 @5xl:grid-cols-1">
                  {cards.map((c) => (
                    <article
                      key={c.id}
                      draggable={!c.locked}
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); setDragging(c.id) }}
                      onDragEnd={() => { setDragging(null); setOver(null) }}
                      className={cn('rounded-xl border border-line bg-panel p-3 text-sm', !c.locked && 'cursor-grab')}
                    >
                      <p className="font-semibold">{c.title}</p>
                      <DriverId>{c.id}</DriverId>
                      <p className="mt-1 text-muted">{c.subtitle}</p>
                      {c.body}
                      {c.application.hiredOn
                        ? <Tag tone="green" className="mt-2">Hired {formatDay(c.application.hiredOn)}</Tag>
                        : <p className="mt-1 text-[13px] text-muted">Updated by {c.application.updatedBy}</p>}
                      {!c.locked && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <Button size="sm" className="w-9 px-0 pointer-coarse:w-11" disabled={s === 0} aria-label={`Move ${c.title} back`} onClick={() => onMove(c.id, s - 1)}><ChevronLeft className="size-4 rotate-90 @5xl:rotate-0" /></Button>
                          <Button size="sm" className="w-9 px-0 pointer-coarse:w-11" disabled={s === stages.length - 1} aria-label={`Move ${c.title} forward`} onClick={() => onMove(c.id, s + 1)}><ChevronRight className="size-4 rotate-90 @5xl:rotate-0" /></Button>
                          {c.actions}
                        </div>
                      )}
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
