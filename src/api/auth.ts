import { ApiError, readDb, readSession, request, resetDb, writeDb, writeSession } from '@/mocks/db'
import type { CarrierWorkspace, RecruiterWorkspace, User, Workspace } from '@/domain/types'

export interface Me {
  user: User
  workspace: Workspace
  workspaces: { id: string; name: string; kind: Workspace['kind'] }[]
}

/** The signed-in user and current workspace, or null. */
function current(): Me | null {
  const session = readSession()
  const db = readDb()
  const record = db.users.find((u) => u.id === session?.userId)
  if (!record || !session || !record.workspaceIds.includes(session.workspaceId)) return null
  const mine = db.workspaces.filter((w) => record.workspaceIds.includes(w.id))
  const workspace = mine.find((w) => w.id === session.workspaceId)
  if (!workspace) return null
  const { password: _password, ...user } = record
  return { user, workspace, workspaces: mine.map(({ id, name, kind }) => ({ id, name, kind })) }
}

export function requireRecruiter(): RecruiterWorkspace {
  const w = current()?.workspace
  if (w?.kind !== 'recruiter') throw new ApiError('Sign in to a recruiter workspace first.')
  return w
}
export function requireCarrier(): CarrierWorkspace {
  const w = current()?.workspace
  if (w?.kind !== 'carrier') throw new ApiError('Sign in to a carrier workspace first.')
  if (!w.verified) throw new ApiError('Your company is not verified yet.')
  return w
}

export const getMe = () => request(current)

export const login = (input: { email: string; password: string }) =>
  request(() => {
    const user = readDb().users.find((u) => u.email === input.email.trim().toLowerCase())
    if (!user || user.password !== input.password) throw new ApiError('Email or password is incorrect.')
    writeSession({ userId: user.id, workspaceId: user.workspaceIds[0] })
  })

export interface SignupInput {
  kind: Workspace['kind']
  name: string
  company: string
  email: string
  password: string
  usdot: string
  mc: string
}
export const signup = (input: SignupInput) =>
  request(() =>
    writeDb((db) => {
      const email = input.email.trim().toLowerCase()
      if (db.users.some((u) => u.email === email)) throw new ApiError('An account with this email already exists.')
      const n = db.nextId++
      const workspace: Workspace = input.kind === 'recruiter'
        ? { kind: 'recruiter', id: `ws-${n}`, name: input.company }
        : {
            kind: 'carrier', id: `ws-${n}`, name: input.company, usdot: input.usdot, mc: input.mc, verified: false, base: '',
            contact: { name: input.name, role: '', phone: '', email }, telegram: '', whatsapp: '', lease: null,
          }
      db.workspaces.push(workspace)
      db.users.push({ id: `user-${n}`, name: input.name, email, password: input.password, workspaceIds: [workspace.id] })
      writeSession({ userId: `user-${n}`, workspaceId: workspace.id })
    }),
  )

export const logout = () => request(() => writeSession(null))

export const switchWorkspace = (workspaceId: string) =>
  request(() => {
    const me = current()
    if (!me?.user.workspaceIds.includes(workspaceId)) throw new ApiError('You are not a member of this workspace.')
    writeSession({ userId: me.user.id, workspaceId })
  })

/** Demo only. The real check compares USDOT and MC numbers with the FMCSA registry. */
export const approveVerificationDemo = () =>
  request(() =>
    writeDb((db) => {
      const w = db.workspaces.find((x) => x.id === current()?.workspace.id)
      if (w?.kind === 'carrier') w.verified = true
    }),
  )

export type WorkspacePatch = Pick<Workspace, 'name'> & Partial<Pick<CarrierWorkspace, 'base' | 'contact' | 'telegram' | 'whatsapp'>>
export const updateWorkspace = (patch: WorkspacePatch) =>
  request(() =>
    writeDb((db) => {
      const w = db.workspaces.find((x) => x.id === current()?.workspace.id)
      if (!w) throw new ApiError('Sign in first.')
      Object.assign(w, w.kind === 'recruiter' ? { name: patch.name } : patch)
    }),
  )

export const resetDemoData = () =>
  request(() => {
    resetDb()
    writeSession(null)
  })
