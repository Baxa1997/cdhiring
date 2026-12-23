import { Check, X } from 'lucide-react'
import { CHECK_LABEL, describeCheck } from '@/domain/matching'
import type { AnonymousDriver, Evaluation, Offer } from '@/domain/types'
import { cn } from '@/lib/cn'

const columns = '@lg:grid @lg:grid-cols-[1.1fr_1.2fr_1.2fr_4.5rem_4.5rem] @lg:gap-x-4'

/** Requirement by requirement: what the offer asks, what the driver has. Two lines each where it is narrow. */
export function ChecksTable({ evaluation, driver, offer }: { evaluation: Evaluation; driver: AnonymousDriver; offer: Offer }) {
  return (
    <div className="@container text-sm">
      <div aria-hidden className={cn('hidden border-b border-line pb-2 font-medium text-muted', columns)}>{['Requirement', 'Offer', 'Driver', 'Weight', 'Result'].map((h) => <span key={h}>{h}</span>)}</div>
      <ul className="divide-y divide-line">
        {evaluation.checks.map((c) => ({ ...c, ...describeCheck(c.key, driver, offer) })).map((c) => (
          <li key={c.key} className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2.5', columns)}>
            <span className="font-medium">{CHECK_LABEL[c.key]}</span>
            <span className="order-4 w-full text-muted @lg:order-none">{' '}<span className="@lg:sr-only">Offer: </span>{c.need}</span>
            <span className="order-5 w-full @lg:order-none">{' '}<span className="text-muted @lg:sr-only">Driver: </span>{c.has}</span>
            <span className="text-muted">{c.must ? 'Must' : 'Preferred'}</span>
            <span className={cn('inline-flex items-center gap-1 self-center @max-lg:ml-auto', c.pass ? 'text-emerald-700' : 'text-amber-700')}>
              {c.pass ? <><Check className="size-4" aria-hidden />Meets</> : <><X className="size-4" aria-hidden />Misses</>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
