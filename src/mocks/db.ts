import { seed, type Db } from './seed'

/**
 * Stand-in for the real database: everything lives in this browser's localStorage.
 * Only `src/api` may import this file.
 */
const DB_KEY = 'cdlhiring.db.v1'
const SESSION_KEY = 'cdlhiring.session'

export class ApiError extends Error {}

const memory = new Map<string, string>()
const store = typeof localStorage === 'undefined'
  ? { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) }
  : localStorage

export function readDb(): Db {
  try {
    const raw = store.getItem(DB_KEY)
    if (raw) return JSON.parse(raw) as Db
  } catch {
    // Unreadable data: start over from the seed.
  }
  const db = seed()
  store.setItem(DB_KEY, JSON.stringify(db))
  return db
}

/** Loads, changes and saves in one go. Nothing is saved if `change` throws. */
export function writeDb<T>(change: (db: Db) => T): T {
  const db = readDb()
  const result = change(db)
  store.setItem(DB_KEY, JSON.stringify(db))
  return result
}

export const resetDb = () => store.removeItem(DB_KEY)

export interface Session { userId: string; workspaceId: string }
export function readSession(): Session | null {
  try {
    return JSON.parse(store.getItem(SESSION_KEY) ?? 'null') as Session | null
  } catch {
    return null
  }
}
export const writeSession = (s: Session | null) => (s ? store.setItem(SESSION_KEY, JSON.stringify(s)) : store.removeItem(SESSION_KEY))

const LATENCY_MS = typeof window === 'undefined' ? 0 : 120
/** Runs a handler like a request: asynchronous, and errors reject the promise. */
export async function request<T>(handler: () => T): Promise<T> {
  await new Promise((r) => setTimeout(r, LATENCY_MS))
  return structuredClone(handler())
}
