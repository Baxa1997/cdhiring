import { Navigate, Route, Routes } from 'react-router'
import { AppLayout } from '@/layout/app-layout'
import { useSession } from '@/layout/session'
import { LoginPage, SignupPage, VerificationPage } from '@/pages/auth'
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
  if (session.isPending) return null
  const me = session.data

  if (!me)
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  if (me.workspace.kind === 'carrier' && !me.workspace.verified) return <VerificationPage />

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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
