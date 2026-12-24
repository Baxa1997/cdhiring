import type { PGlite } from '@electric-sql/pglite'
import { worker } from '@electric-sql/pglite/worker'
import { openDatabase } from './database'
import { loadSnapshot } from './storage'

/**
 * PGlite passes only an error's message to the page. The Postgres code tells our own
 * messages from technical failures, so it travels in front of the message. See failure().
 */
function keepErrorCodes(db: PGlite) {
  for (const method of ['execProtocol', 'execProtocolStream'] as const) {
    const run = db[method].bind(db) as (...args: unknown[]) => Promise<never>
    db[method] = (...args: unknown[]) => run(...args).catch((e: { message: string; code?: string }) => { throw new Error(`${e.code}: ${e.message}`) })
  }
  return db
}

// One tab runs the database, the others share it. When that tab closes, another one takes
// over and starts from the snapshot.
void worker({ init: async () => keepErrorCodes(await openDatabase(await loadSnapshot().catch(() => undefined))) })
