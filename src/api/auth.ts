import type { CarrierWorkspace, User, Workspace } from '@/domain/types'
import { call, callWorkspace, getWorkspaceId, setWorkspaceId, supabase } from './client'

export interface Me {
  user: User
  /** Null for an account that belongs to no company yet. */
  workspace: Workspace | null
  workspaces: Workspace[]
}

export async function getMe(): Promise<Me | null> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return null
  const me = await call<{ user: User; workspaces: Workspace[] } | null>('me')
  if (!me) {
    // The account was deleted while this browser was still signed in.
    await supabase.auth.signOut({ scope: 'local' })
    return null
  }
  const workspace = me.workspaces.find((w) => w.id === getWorkspaceId()) ?? me.workspaces[0] ?? null
  setWorkspaceId(workspace?.id ?? null)
  return { ...me, workspace }
}

export async function login({ email, password }: { email: string; password: string }) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw new Error(error.code === 'invalid_credentials' ? 'Email or password is incorrect.' : error.message)
}

export interface SignupInput {
  kind: Workspace['kind']
  name: string
  company: string
  email: string
  password: string
  usdot: string
  mc: string
}
/** The database creates the company from the metadata. */
export async function signup({ email, password, ...metadata }: SignupInput): Promise<{ confirmEmail: boolean }> {
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: metadata, emailRedirectTo: window.location.origin } })
  if (error) throw new Error(error.code === 'user_already_exists' ? 'An account with this email already exists.' : error.message)
  return { confirmEmail: !data.session }
}

export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/new-password` })
  if (error) throw new Error(error.message)
}
export async function setPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw new Error(error.message)
}

export async function logout() {
  await supabase.auth.signOut({ scope: 'local' })
  setWorkspaceId(null)
}

export async function switchWorkspace(id: string) {
  setWorkspaceId(id)
}

export type WorkspacePatch = Pick<Workspace, 'name'> & Partial<Pick<CarrierWorkspace, 'base' | 'contact' | 'telegram' | 'whatsapp'>>
export const updateWorkspace = (patch: WorkspacePatch) => callWorkspace<void>('update_workspace', { p_patch: patch })
