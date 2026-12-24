import { createClient } from '@supabase/supabase-js'
import { demoClient } from '@/demo/client'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
/** Without Supabase settings the app runs on sample data in this browser. */
export const isDemo = !url && !key
/** Only one of the two is set: a mistake that must not silently show the demo. */
export const isMisconfigured = !isDemo && !(url && key)

/** The publishable key is meant for browsers. Never put a secret or service_role key here. */
export const supabase = isDemo
  ? (demoClient as unknown as ReturnType<typeof createClient>)
  : createClient(url || 'http://localhost', key || 'missing')

const WORKSPACE_KEY = 'cdlhiring.workspace'
const storage = typeof localStorage === 'undefined' ? null : localStorage
let workspaceId = storage?.getItem(WORKSPACE_KEY) ?? null
export const getWorkspaceId = () => workspaceId
/** Only a preference. The database checks membership on every call. */
export function setWorkspaceId(id: string | null) {
  workspaceId = id
  if (id) storage?.setItem(WORKSPACE_KEY, id)
  else storage?.removeItem(WORKSPACE_KEY)
}

/** The database refused because of who asks: blocked, removed from the company, or not allowed. */
export class AccessError extends Error {}

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) {
    // P0001 and 42501 carry our own messages. Anything else is a technical failure.
    if (error.code === '42501') throw new AccessError(error.message)
    if (error.code === 'P0001') throw new Error(error.message)
    console.error(name, error)
    throw new Error('Something went wrong. Check your connection and try again.')
  }
  return data as T
}
/** A call on behalf of the current workspace. */
export const callWorkspace = <T,>(name: string, args: Record<string, unknown> = {}) => call<T>(name, { p_workspace: workspaceId, ...args })
