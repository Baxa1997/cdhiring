import type { PGliteInterface, Transaction } from '@electric-sql/pglite'

const SESSION_KEY = 'cdlhiring.demo-user'
const storage = typeof localStorage === 'undefined' ? null : localStorage
let userId = storage?.getItem(SESSION_KEY) ?? null
function setUser(id: string | null) {
  userId = id
  if (id) storage?.setItem(SESSION_KEY, id)
  else storage?.removeItem(SESSION_KEY)
}

let opening: Promise<PGliteInterface> | undefined
export function database() {
  opening ??= open().catch((e: unknown) => {
    opening = undefined
    throw e
  })
  return opening
}
async function open(): Promise<PGliteInterface> {
  // Tests run in Node, without workers.
  if (typeof Worker === 'undefined') return (await import('./database')).openDatabase()
  const { PGliteWorker } = await import('@electric-sql/pglite/worker')
  return PGliteWorker.create(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }))
}

const failure = (e: unknown) => {
  const { message = 'Unknown error', code = '' } = (e ?? {}) as { message?: string; code?: string }
  // The worker puts the code in front of the message.
  const [, sent, text] = /^([0-9A-Z]{5}): ([^]*)$/.exec(message) ?? []
  return sent ? { message: text, code: sent } : { message, code }
}
const session = () => (userId ? { user: { id: userId } } : null)

/** Keeps the current rows for the next visit. The lock stops two tabs from saving out of order. */
async function save() {
  if (typeof indexedDB === 'undefined') return
  const [db, { saveSnapshot }] = await Promise.all([database(), import('./storage')])
  await navigator.locks.request('cdlhiring-demo-save', async () => {
    const { rows } = await db.query<{ data: unknown }>('select demo.snapshot() as data')
    await saveSnapshot(rows[0].data)
  })
}

/** Runs as the signed-in user, with the same rights as a request to Supabase. */
const asUser = <T,>(run: (tx: Transaction) => Promise<T>) =>
  database().then((db) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('role', $2, true)`, [userId ?? '', userId ? 'authenticated' : 'anon'])
      return run(tx)
    }),
  )

/** The part of the Supabase client that src/api uses, on top of the database in this browser. */
export const demoClient = {
  async rpc(name: string, args: Record<string, unknown> = {}) {
    try {
      const params = Object.keys(args).map((key, i) => `${key} => $${i + 1}`)
      const { data, changed } = await asUser(async (tx) => {
        const { rows } = await tx.query<{ data: unknown }>(`select public.${name}(${params.join(', ')}) as data`, Object.values(args))
        // Postgres only numbers transactions that write.
        const { rows: writes } = await tx.query<{ changed: boolean }>('select pg_current_xact_id_if_assigned() is not null as changed')
        return { data: rows[0].data, changed: writes[0].changed }
      })
      if (changed) await save()
      return { data, error: null }
    } catch (e) {
      return { data: null, error: failure(e) }
    }
  },
  auth: {
    getSession: async () => ({ data: { session: session() }, error: null }),
    async signInWithPassword({ email, password }: { email: string; password: string }) {
      const { rows } = await (await database()).query<{ id: string }>(
        'select id from auth.users where email = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)', [email, password])
      if (!rows[0]) return { data: { session: null }, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } }
      setUser(rows[0].id)
      return { data: { session: session() }, error: null }
    },
    async signUp({ email, password, options }: { email: string; password: string; options: { data: object } }) {
      try {
        const { rows } = await (await database()).query<{ id: string }>(
          `insert into auth.users (email, encrypted_password, raw_user_meta_data, email_confirmed_at) values (lower($1), extensions.crypt($2, extensions.gen_salt('bf')), $3, now()) returning id`,
          [email, password, options.data])
        await save()
        setUser(rows[0].id)
        return { data: { session: session() }, error: null }
      } catch (e) {
        const error = failure(e)
        return { data: { session: null }, error: error.code === '23505' ? { ...error, code: 'user_already_exists' } : error }
      }
    },
    async signOut() {
      setUser(null)
      return { error: null }
    },
    resetPasswordForEmail: async () => ({ data: null, error: { code: 'demo', message: 'The demo cannot send emails.' } }),
    updateUser: async () => ({ data: null, error: { code: 'demo', message: 'The demo cannot change passwords.' } }),
  },
}

/** Demo only: a new account cannot reach the admin page, so it may approve itself. */
export async function approveDemoCarrier(workspaceId: string) {
  await (await database()).query('update app.workspaces set verified = true, blocked = false where id = $1', [workspaceId])
  await save()
}

/** Puts the sample data back and signs out. */
export async function resetDemo() {
  const { default: seed } = await import('../../supabase/seed.sql?raw')
  await (await database()).transaction(async (tx) => {
    await tx.exec('truncate auth.users, app.workspaces cascade')
    await tx.exec(seed)
  })
  await save()
  setUser(null)
}
