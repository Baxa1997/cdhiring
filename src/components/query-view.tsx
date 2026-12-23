import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Button } from './ui'

/** Loading and error states for one query, then the content. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data)
  if (query.isError)
    return (
      <div role="alert" className="py-16 text-center">
        <p className="mb-4">{query.error.message}</p>
        <Button onClick={() => void query.refetch()}>Try again</Button>
      </div>
    )
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      {[24, 40, 40].map((h, i) => <div key={i} style={{ height: h * 4 }} className="animate-pulse rounded-2xl bg-hover" />)}
    </div>
  )
}
