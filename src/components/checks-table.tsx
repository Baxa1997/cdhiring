import { Check, X } from 'lucide-react'
import { CHECK_LABEL, describeCheck } from '@/domain/matching'
import type { AnonymousDriver, Evaluation, Offer } from '@/domain/types'

/** Requirement by requirement: what the offer asks, what the driver has. */
export function ChecksTable({ evaluation, driver, offer }: { evaluation: Evaluation; driver: AnonymousDriver; offer: Offer }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="text-muted">
          <tr className="border-b border-line">{['Requirement', 'Offer', 'Driver', 'Weight', 'Result'].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {evaluation.checks.map((c) => ({ ...c, ...describeCheck(c.key, driver, offer) })).map((c) => (
            <tr key={c.key}>
              <th scope="row" className="py-2.5 pr-4 font-medium">{CHECK_LABEL[c.key]}</th>
              <td className="py-2.5 pr-4 text-muted">{c.need}</td>
              <td className="py-2.5 pr-4">{c.has}</td>
              <td className="py-2.5 pr-4 text-muted">{c.must ? 'Must' : 'Preferred'}</td>
              <td className="py-2.5">
                {c.pass
                  ? <span className="inline-flex items-center gap-1 text-emerald-700"><Check className="size-4" aria-hidden />Meets</span>
                  : <span className="inline-flex items-center gap-1 text-amber-700"><X className="size-4" aria-hidden />Misses</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
