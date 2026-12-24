import { Navigate, Route, Routes, useLocation } from 'react-router'
import { isDemo, isMisconfigured } from '@/api/client'
import { AppLayout } from '@/layout/app-layout'
import { useSession } from '@/layout/session'
import { AdminPage } from '@/pages/admin/page'
import { ForgotPasswordPage, LoadFailedPage, LoginPage, NewPasswordPage, NoWorkspacePage, NotConfiguredPage, SignupPage, VerificationPage } from '@/pages/auth'
import { CarrierHome } from '@/pages/carrier/home'
import { MatchesPage } from '@/pages/carrier/matches'
import { OffersPage } from '@/pages/carrier/offers'
import { PartnersPage } from '@/pages/carrier/partners'
import { PipelinePage } from '@/pages/carrier/pipeline'
import { PrivacyPage } from '@/pages/carrier/privacy'
import { CarriersPage } from '@/pages/recruiter/carriers'
import { DriverPage } from '@/pages/recruiter/driver'
import { RecruiterHome } from '@/pages/recruiter/home'
import { LeadsPage } from '@/pages/recruiter/leads'
import { OpenToWorkPage } from '@/pages/recruiter/open-to-work'
import { PlacementsPage } from '@/pages/recruiter/placements'
import { SubmissionsPage } from '@/pages/recruiter/submissions'
import { SettingsPage } from '@/pages/settings'

export function App() {
  const session = useSession()
  const location = useLocation()
  if (isMisconfigured) return <NotConfiguredPage />
  // Only the first visit to the demo takes long enough to notice.
  if (session.isPending) return isDemo ? <p role="status" className="grid min-h-dvh place-items-center text-muted">Preparing the demo…</p> : null
  if (session.isError) return <LoadFailedPage message={session.error.message} onRetry={() => void session.refetch()} />
  const me = session.data

  if (!me)
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  // The reset link signs the user in first, then lands here.
  if (location.pathname === '/new-password') return <NewPasswordPage />
  if (!me.workspace || (me.workspace.kind === 'carrier' && !me.workspace.verified)) {
    if (me.user.admin && location.pathname === '/admin') return <AdminPage standalone />
    return me.workspace ? <VerificationPage key={me.workspace.id} /> : <NoWorkspacePage />
  }

  return (
    // A new key per workspace drops all page state when the user switches.
    <Routes key={me.workspace.id}>
      <Route element={<AppLayout />}>
        {me.workspace.kind === 'recruiter' ? (
          <>
            <Route index element={<RecruiterHome />} />
            <Route path="leads" element={<LeadsPage />} />
            <Route path="open-to-work" element={<OpenToWorkPage />} />
            <Route path="drivers/:id" element={<DriverPage />} />
            <Route path="submissions" element={<SubmissionsPage />} />
            <Route path="placements" element={<PlacementsPage />} />
            <Route path="carriers" element={<CarriersPage />} />
          </>
        ) : (
          <>
            <Route index element={<CarrierHome />} />
            <Route path="matches" element={<MatchesPage />} />
            <Route path="offers" element={<OffersPage />} />
            <Route path="pipeline" element={<PipelinePage />} />
            <Route path="partners" element={<PartnersPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
          </>
        )}
        <Route path="settings" element={<SettingsPage />} />
        {me.user.admin && <Route path="admin" element={<AdminPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
