import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { SessionProvider } from '../lib/session'
import { isAdminPath } from '../routing'
import { Shell } from '../shell/Shell'
import { ScreenLoading } from '../ui/bits'
import { ToastProvider } from '../ui/kit'
import { HardRedirect, RequireMember, RequireUser } from './guards'

const HomePage = lazy(() => import('../public/HomePage'))
const WaitingPage = lazy(() => import('../public/HomePage').then((m) => ({ default: m.WaitingPage })))
const LoginPage = lazy(() => import('../public/LoginPage'))
const RegisterPage = lazy(() => import('../public/RegisterPage'))
const SubscribePage = lazy(() => import('../public/SubscribePage'))
const BillingReturnPage = lazy(() => import('../public/BillingReturnPage'))
const TestCheckoutPage = lazy(() => import('../public/TestCheckoutPage'))
const LegalPage = lazy(() => import('../public/LegalPage'))
const CancelPage = lazy(() => import('../public/CancelPage'))
const AccountPage = lazy(() => import('../member/AccountPage'))
const NotificationsPage = lazy(() => import('../member/NotificationsPage'))
const MentoringPage = lazy(() => import('../member/MentoringPage'))
const CommunityPage = lazy(() => import('../community/CommunityPage'))
const RoomPage = lazy(() => import('../community/RoomPage'))
const PostPage = lazy(() => import('../community/PostPage'))
const MemberPage = lazy(() => import('../community/MemberPage'))
const BrowsePage = lazy(() => import('../browse/BrowsePage'))
const TracksPage = lazy(() => import('../browse/TracksPage'))
const SearchPage = lazy(() => import('../browse/SearchPage'))
const TrackPage = lazy(() => import('../browse/TrackPage'))
const InstructorPage = lazy(() => import('../browse/InstructorPage'))
const EventsPage = lazy(() => import('../live/EventsPage'))
const PlayPage = lazy(() => import('../watch/PlayPage'))
const WatchPage = lazy(() => import('../watch/WatchPage'))
const IntroPreview = lazy(() => import('../intro/IntroPreview'))
const PlayerPreview = lazy(() => import('../watch/PlayerPreview'))
// the art studio stays out of the production build
const ArtStudio = import.meta.env.DEV ? lazy(() => import('../dev/ArtStudio')) : () => null

function Fallback() {
  const { pathname } = useLocation()
  if (isAdminPath(pathname)) return <HardRedirect />
  return <Navigate to="/" replace />
}

export default function App() {
  return (
    <SessionProvider>
      <ToastProvider>
      <Suspense fallback={<ScreenLoading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/waiting" element={<WaitingPage />} />
          <Route path="/clock" element={<Navigate to="/waiting" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/offer" element={<Navigate to="/" replace />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/legal/:doc" element={<LegalPage />} />
          <Route path="/cancel" element={<CancelPage />} />
          <Route path="/subscribe" element={<SubscribePage />} />
          <Route path="/app/subscribe" element={<SubscribePage />} />
          <Route path="/billing/return" element={<RequireUser><BillingReturnPage /></RequireUser>} />
          <Route path="/billing/test-checkout/:checkoutId" element={<RequireUser><TestCheckoutPage /></RequireUser>} />
          {import.meta.env.DEV && <Route path="/dev/intro" element={<IntroPreview />} />}
          {import.meta.env.DEV && <Route path="/dev/player" element={<PlayerPreview />} />}
          {import.meta.env.DEV && <Route path="/dev/art" element={<ArtStudio />} />}
          {import.meta.env.DEV && <Route path="/dev/teaser" element={<WaitingPage force="TEASER" />} />}
          {import.meta.env.DEV && <Route path="/dev/landing" element={<HomePage force="SALE_OPEN" />} />}

          <Route
            path="/app"
            element={
              <RequireMember>
                <Shell />
              </RequireMember>
            }
          >
            <Route index element={<BrowsePage />} />
            <Route path="tracks" element={<TracksPage />} />
            <Route path="tracks/:slug" element={<TrackPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="instructors/:id" element={<InstructorPage />} />
            <Route path="mentoring" element={<MentoringPage />} />
            <Route path="community" element={<CommunityPage />} />
            <Route path="community/post/:id" element={<PostPage />} />
            <Route path="community/:slug" element={<RoomPage />} />
            <Route path="members/:id" element={<MemberPage />} />
            <Route path="lessons/:id" element={<WatchPage />} />
          </Route>
          {/* Account and notifications stay open to people without access (for example after a failed renewal). */}
          <Route
            path="/app"
            element={
              <RequireUser>
                <Shell />
              </RequireUser>
            }
          >
            <Route path="account" element={<AccountPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
          </Route>
          <Route path="/app/play/:slug" element={<RequireMember><PlayPage /></RequireMember>} />

          <Route path="*" element={<Fallback />} />
        </Routes>
      </Suspense>
      </ToastProvider>
    </SessionProvider>
  )
}
