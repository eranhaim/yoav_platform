import { MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { SessionProvider, useSession } from '../lib/session'
import { isAdminPath } from '../routing'
import { AdminShell } from './components/AdminShell'
import { RequireAdmin } from './components/guards'
import { PageLoading, ToastProvider } from './components/ui'

// The back office: its own bundle and its own styles, loaded only on /admin.

// Operations
const DashboardPage = lazy(() => import('./ops/DashboardPage'))
const MembersPage = lazy(() => import('./ops/MembersPage'))
const MemberPage = lazy(() => import('./ops/MemberPage'))
const BillingAdminPage = lazy(() => import('./ops/BillingPage'))
const SettingsPage = lazy(() => import('./ops/SettingsPage'))
const AuditPage = lazy(() => import('./ops/AuditPage'))
const LeadsPage = lazy(() => import('./ops/LeadsPage'))
// Content
const ContentPage = lazy(() => import('./content/ContentPage'))
const TrackEditPage = lazy(() => import('./content/TrackEditPage'))
const LessonEditPage = lazy(() => import('./content/LessonEditPage'))
const InstructorsPage = lazy(() => import('./content/InstructorsPage'))
const EventsAdminPage = lazy(() => import('./content/EventsAdminPage'))
const ModerationPage = lazy(() => import('./content/ModerationPage'))
const MentoringQueuePage = lazy(() => import('./content/MentoringQueuePage'))
const ArticlesAdminPage = lazy(() => import('./content/ArticlesAdminPage'))
const ArticleEditPage = lazy(() => import('./content/ArticleEditPage'))
const ReelsAdminPage = lazy(() => import('./content/ReelsAdminPage'))
const RoomsAdminPage = lazy(() => import('./content/RoomsAdminPage'))

/** The team starts on the dashboard. Instructors and creators start in their studio: the dashboard is for staff. */
function AdminHome() {
  const { me } = useSession()
  return me?.isStaff ? <DashboardPage /> : <Navigate to="/admin/content" replace />
}

/** Every other screen belongs to the member app: it loads with a full page load. */
function useHandOff(): boolean {
  const { pathname } = useLocation()
  const away = !isAdminPath(pathname)
  useEffect(() => {
    if (away) window.location.replace(window.location.href)
  }, [away, pathname])
  return away
}

export default function App() {
  const away = useHandOff()
  if (away) return null
  return (
    <MotionConfig reducedMotion="user">
      <SessionProvider>
        <ToastProvider>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route
                path="/admin"
                element={
                  <RequireAdmin>
                    <AdminShell />
                  </RequireAdmin>
                }
              >
                <Route index element={<AdminHome />} />
                <Route path="members" element={<MembersPage />} />
                <Route path="members/:id" element={<MemberPage />} />
                <Route path="billing" element={<BillingAdminPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="audit" element={<AuditPage />} />
                <Route path="leads" element={<LeadsPage />} />
                <Route path="content" element={<ContentPage />} />
                <Route path="content/tracks/:id" element={<TrackEditPage />} />
                <Route path="content/lessons/:id" element={<LessonEditPage />} />
                <Route path="instructors" element={<InstructorsPage />} />
                <Route path="events" element={<EventsAdminPage />} />
                <Route path="community" element={<ModerationPage />} />
                <Route path="rooms" element={<RoomsAdminPage />} />
                <Route path="mentoring" element={<MentoringQueuePage />} />
                <Route path="articles" element={<ArticlesAdminPage />} />
                <Route path="articles/:id" element={<ArticleEditPage />} />
                <Route path="reels" element={<ReelsAdminPage />} />
                <Route path="*" element={<AdminHome />} />
              </Route>
            </Routes>
          </Suspense>
        </ToastProvider>
      </SessionProvider>
    </MotionConfig>
  )
}
