import { worker } from '@electric-sql/pglite/worker'
import { openDatabase } from './database'
import { loadSnapshot } from './storage'

// One tab runs the database, the others share it. When that tab closes, another one takes
// over and starts from the snapshot.
void worker({ init: async () => openDatabase(await loadSnapshot().catch(() => undefined)) })
