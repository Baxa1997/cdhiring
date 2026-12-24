import { useState } from 'react'

const PREFIX = 'cdlhiring.note.'

/**
 * An unsaved note about a driver, or an answer to a carrier, kept until this tab closes: a phone may drop the page from memory
 * while the user is in the dialer.
 */
export function useNoteDraft(id: string) {
  const key = PREFIX + id
  const [note, setNote] = useState(() => sessionStorage.getItem(key) ?? '')
  const change = (next: string) => {
    if (next) sessionStorage.setItem(key, next)
    else sessionStorage.removeItem(key)
    setNote(next)
  }
  return [note, change] as const
}

export function clearNoteDrafts() {
  for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key)
}
