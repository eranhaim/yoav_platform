import { MotionConfig } from 'motion/react'
import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AdminShell } from './components/AdminShell'
import { RequireAdmin, RequireMember, RequireUser } from './components/guards'
import { Shell } from './components/Shell'
import { PageLoading, ToastProvider } from './components/ui'
import { SessionProvider } from './lib/session'
import { ThemeProvider, ThemeSwitcher } from './theme/ThemeProvider'
import { ThemedOffer, ThemedTeaser } from './theme/Themed'

// Public (A)
const HomePage = lazy(() => import('./pages/public/HomePage'))
const LoginPage = lazy(() => import('./pages/public/LoginPage'))
const RegisterPage = lazy(() => import('./pages/public/RegisterPage'))
const LegalPage = lazy(() => import('./pages/public/LegalPage'))
const CancelPage = lazy(() => import('./pages/public/CancelPage'))
const TestCheckoutPage = lazy(() => import('./pages/public/TestCheckoutPage'))
const BillingReturnPage = lazy(() => import('./pages/public/BillingReturnPage'))
const SubscribePage = lazy(() => import('./pages/public/SubscribePage'))
// Learning (B)
const TodayPage = lazy(() => import('./pages/learn/TodayPage'))
const TracksPage = lazy(() => import('./pages/learn/TracksPage'))
const TrackPage = lazy(() => import('./pages/learn/TrackPage'))
const LessonPage = lazy(() => import('./pages/learn/LessonPage'))
const EventsPage = lazy(() => import('./pages/learn/EventsPage'))
const InstructorPage = lazy(() => import('./pages/learn/InstructorPage'))
// Community, mentoring, account (C)
const CommunityPage = lazy(() => import('./pages/community/CommunityPage'))
const RoomPage = lazy(() => import('./pages/community/RoomPage'))
const PostPage = lazy(() => import('./pages/community/PostPage'))
const CommunityMemberPage = lazy(() => import('./pages/community/MemberPage'))
const MentoringPage = lazy(() => import('./pages/account/MentoringPage'))
const NotificationsPage = lazy(() => import('./pages/account/NotificationsPage'))
const AccountPage = lazy(() => import('./pages/account/AccountPage'))
// Admin ops (D1)
const DashboardPage = lazy(() => import('./pages/admin/ops/DashboardPage'))
const LeadsPage = lazy(() => import('./pages/admin/ops/LeadsPage'))
const MembersPage = lazy(() => import('./pages/admin/ops/MembersPage'))
const MemberPage = lazy(() => import('./pages/admin/ops/MemberPage'))
const BillingAdminPage = lazy(() => import('./pages/admin/ops/BillingPage'))
const LaunchPage = lazy(() => import('./pages/admin/ops/LaunchPage'))
const AuditPage = lazy(() => import('./pages/admin/ops/AuditPage'))
// Admin content (D2)
const ContentPage = lazy(() => import('./pages/admin/content/ContentPage'))
const TrackEditPage = lazy(() => import('./pages/admin/content/TrackEditPage'))
const LessonEditPage = lazy(() => import('./pages/admin/content/LessonEditPage'))
const InstructorsPage = lazy(() => import('./pages/admin/content/InstructorsPage'))
const EventsAdminPage = lazy(() => import('./pages/admin/content/EventsAdminPage'))
const ModerationPage = lazy(() => import('./pages/admin/content/ModerationPage'))
const MentoringQueuePage = lazy(() => import('./pages/admin/content/MentoringQueuePage'))

const member = (el: React.ReactNode) => <RequireMember>{el}</RequireMember>

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
      <SessionProvider>
        <ToastProvider>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/offer" element={<ThemedOffer />} />
              {import.meta.env.DEV && (
                // Development only: the teaser with a launch date 9 days ahead, whatever the launch state.
                <Route
                  path="/dev/teaser"
                  element={<ThemedTeaser launch={{ state: 'TEASER', launchAt: new Date(Date.now() + 9 * 86_400_000 + 5_000_000).toISOString(), serverNow: new Date().toISOString(), saleOpen: false, price: null, skewMs: 0 }} />}
                />
              )}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/legal/:doc" element={<LegalPage />} />
              <Route path="/cancel" element={<CancelPage />} />
              <Route path="/billing/test-checkout/:checkoutId" element={<RequireUser><TestCheckoutPage /></RequireUser>} />
              <Route path="/billing/return" element={<RequireUser><BillingReturnPage /></RequireUser>} />
              <Route path="/app/subscribe" element={<RequireUser><SubscribePage /></RequireUser>} />

              <Route path="/app" element={<RequireUser><Shell /></RequireUser>}>
                <Route index element={member(<TodayPage />)} />
                <Route path="tracks" element={member(<TracksPage />)} />
                <Route path="tracks/:slug" element={member(<TrackPage />)} />
                <Route path="lessons/:id" element={member(<LessonPage />)} />
                <Route path="events" element={member(<EventsPage />)} />
                <Route path="instructors/:id" element={member(<InstructorPage />)} />
                <Route path="community" element={member(<CommunityPage />)} />
                <Route path="community/post/:id" element={member(<PostPage />)} />
                <Route path="community/:slug" element={member(<RoomPage />)} />
                <Route path="members/:id" element={member(<CommunityMemberPage />)} />
                <Route path="mentoring" element={member(<MentoringPage />)} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="account" element={<AccountPage />} />
              </Route>

              <Route path="/admin" element={<RequireAdmin><AdminShell /></RequireAdmin>}>
                <Route index element={<DashboardPage />} />
                <Route path="leads" element={<LeadsPage />} />
                <Route path="members" element={<MembersPage />} />
                <Route path="members/:id" element={<MemberPage />} />
                <Route path="billing" element={<BillingAdminPage />} />
                <Route path="launch" element={<LaunchPage />} />
                <Route path="audit" element={<AuditPage />} />
                <Route path="content" element={<ContentPage />} />
                <Route path="content/tracks/:id" element={<TrackEditPage />} />
                <Route path="content/lessons/:id" element={<LessonEditPage />} />
                <Route path="instructors" element={<InstructorsPage />} />
                <Route path="events" element={<EventsAdminPage />} />
                <Route path="community" element={<ModerationPage />} />
                <Route path="mentoring" element={<MentoringQueuePage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ToastProvider>
      </SessionProvider>
      <ThemeSwitcher />
      </ThemeProvider>
    </MotionConfig>
  )
}
