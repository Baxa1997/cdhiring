import type { CarrierWorkspace } from '@/domain/types'
import { call } from './client'

/** A company as the platform owner sees it. Drivers are not part of it. */
export interface Company {
  id: string
  kind: 'recruiter' | 'carrier'
  name: string
  usdot: string
  mc: string
  base: string
  contact: CarrierWorkspace['contact']
  /** Recruiters are always approved. */
  state: 'waiting' | 'approved' | 'blocked'
  /** The last reason for a block. Stays while the carrier waits for a new check. */
  blockReason: string
  createdAt: string
  reviewedAt: string | null
  /** Drivers a block would send back to their recruiters. */
  inHiring: number
  /** Without a name: was added, but has no account yet. */
  people: { email: string; name: string | null }[]
}

export const listCompanies = () => call<Company[]>('admin_companies')
export const approveCompany = (id: string) => call<void>('admin_approve', { p_company: id })
export const blockCompany = ({ id, reason }: { id: string; reason: string }) => call<void>('admin_block', { p_company: id, p_reason: reason })
/** Carriers cannot do this themselves, because the check covers the name. */
export const renameCompany = ({ id, name }: { id: string; name: string }) => call<void>('admin_rename', { p_company: id, p_name: name })
/** Resolves to false when the person has no account yet. They join when they sign up. */
export const addPerson = ({ id, email }: { id: string; email: string }) => call<boolean>('admin_add_person', { p_company: id, p_email: email })
export const removePerson = ({ id, email }: { id: string; email: string }) => call<void>('admin_remove_person', { p_company: id, p_email: email })
