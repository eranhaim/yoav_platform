import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { SessionProvider, useSession } from '../lib/session'
import { isAdminPath } from '../routing'
import { Shell } from '../shell/Shell'
import { ScreenLoading } from '../ui/bits'
import { ToastProvider } from '../ui/kit'
import { HardRedirect, MembersOnly, RequireMember, RequireUser } from './guards'
import { CommunityHome, MyProfile, OldAccount, OldMarket, OldPost, OldRoom } from './redirects'

const HomePage = lazy(() => import('../public/HomePage'))
const WaitingPage = lazy(() => import('../public/HomePage').then((m) => ({ default: m.WaitingPage })))
const LoginPage = lazy(() => import('../public/LoginPage'))
const ForgotPage = lazy(() => import('../public/ForgotPage'))
const ResetPage = lazy(() => import('../public/ResetPage'))
const RegisterPage = lazy(() => import('../public/RegisterPage'))
const PhotoStepPage = lazy(() => import('../public/PhotoStepPage'))
const SubscribePage = lazy(() => import('../public/SubscribePage'))
const JoinPage = lazy(() => import('../public/JoinPage'))
const BillingReturnPage = lazy(() => import('../public/BillingReturnPage'))
const TestCheckoutPage = lazy(() => import('../public/TestCheckoutPage'))
const LegalPage = lazy(() => import('../public/LegalPage'))
const CancelPage = lazy(() => import('../public/CancelPage'))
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
const ArticlesPage = lazy(() => import('../articles/ArticlesPage'))
const ArticlePage = lazy(() => import('../articles/ArticlePage'))
const PlayPage = lazy(() => import('../watch/PlayPage'))
const ReelsPage = lazy(() => import('../reels/ReelsPage'))
const WatchPage = lazy(() => import('../watch/WatchPage'))
const IntroPreview = lazy(() => import('../intro/IntroPreview'))
const PlayerPreview = lazy(() => import('../watch/PlayerPreview'))
// the art studio stays out of the production build
const ArtStudio = import.meta.env.DEV ? lazy(() => import('../dev/ArtStudio')) : () => null

/**
 * Loads the code of the pages a person will likely open next, while the browser is idle,
 * so a click opens the page at once (no spinner). Members get the club; visitors get the join path.
 */
function Prefetch() {
  const { me } = useSession()
  const member = !!me?.hasAccess
  useEffect(() => {
    if (me === undefined) return
    const pages = member
      ? [() => import('../browse/BrowsePage'), () => import('../browse/TrackPage'), () => import('../browse/TracksPage'), () => import('../watch/WatchPage'), () => import('../community/CommunityPage'), () => import('../live/EventsPage')]
      : [() => import('../public/JoinPage'), () => import('../public/SubscribePage'), () => import('../public/RegisterPage'), () => import('../public/LoginPage')]
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1200))
    const cancel = window.cancelIdleCallback ?? window.clearTimeout
    let i = 0
    let id = 0
    const next = () => {
      const load = pages[i++]
      if (!load) return
      void load().catch(() => undefined)
      id = idle(next) as number
    }
    id = idle(next) as number
    return () => cancel(id)
  }, [me, member])
  return null
}

function Fallback() {
  const { pathname } = useLocation()
  if (isAdminPath(pathname)) return <HardRedirect />
  return <Navigate to="/" replace />
}

export default function App() {
  return (
    <SessionProvider>
      <ToastProvider>
      <Prefetch />
      <Suspense fallback={<ScreenLoading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/waiting" element={<WaitingPage />} />
          <Route path="/clock" element={<Navigate to="/waiting" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot" element={<ForgotPage />} />
          <Route path="/reset" element={<ResetPage />} />
          <Route path="/offer" element={<Navigate to="/" replace />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/photo" element={<RequireUser><PhotoStepPage /></RequireUser>} />
          <Route path="/legal/:doc" element={<LegalPage />} />
          <Route path="/cancel" element={<CancelPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/subscribe" element={<SubscribePage />} />
          <Route path="/app/subscribe" element={<SubscribePage />} />
          <Route path="/billing/return" element={<RequireUser><BillingReturnPage /></RequireUser>} />
          <Route path="/billing/test-checkout/:checkoutId" element={<RequireUser><TestCheckoutPage /></RequireUser>} />
          {import.meta.env.DEV && <Route path="/dev/intro" element={<IntroPreview />} />}
          {import.meta.env.DEV && <Route path="/dev/player" element={<PlayerPreview />} />}
          {import.meta.env.DEV && <Route path="/dev/art" element={<ArtStudio />} />}
          {import.meta.env.DEV && <Route path="/dev/teaser" element={<WaitingPage force="TEASER" />} />}
          {import.meta.env.DEV && <Route path="/dev/landing" element={<HomePage force="SALE_OPEN" />} />}

          {/* One Shell for all of /app: two sibling layouts rebuilt the whole screen (top bar included) on each
              move between them, which looked like a page refresh (for example the bell from the community). */}
          <Route
            path="/app"
            element={
              <RequireUser>
                <Shell />
              </RequireUser>
            }
          >
            <Route element={<MembersOnly />}>
              <Route index element={<BrowsePage />} />
              <Route path="tracks" element={<TracksPage />} />
              <Route path="tracks/:slug" element={<TrackPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="articles" element={<ArticlesPage />} />
              <Route path="articles/:slug" element={<ArticlePage />} />
              <Route path="instructors/:id" element={<InstructorPage />} />
              <Route path="instructors/:id/reels" element={<InstructorPage tab="reels" />} />
              <Route path="mentoring" element={<MentoringPage />} />
              {/* The community: one address per section, room and post. */}
              <Route path="community" element={<CommunityHome />} />
              <Route path="community/posts" element={<CommunityPage tab="posts" />} />
              <Route path="community/rooms" element={<CommunityPage tab="rooms" />} />
              <Route path="community/reels" element={<CommunityPage tab="reels" />} />
              <Route path="community/market" element={<CommunityPage tab="market" />} />
              <Route path="community/posts/:id" element={<PostPage />} />
              <Route path="community/rooms/:slug" element={<RoomPage />} />
              <Route path="community/post/:id" element={<OldPost />} />
              <Route path="community/:slug" element={<OldRoom />} />
              <Route path="market" element={<OldMarket />} />
              <Route path="lessons/:id" element={<WatchPage />} />
            </Route>
            {/* The profile holds my account, so it stays open to people without access (for example after a
                failed renewal): the page itself shows them only their own account sections. */}
            <Route path="members/:id" element={<MemberPage />} />
            <Route path="members/:id/:section" element={<MemberPage />} />
            <Route path="me" element={<MyProfile />} />
            <Route path="me/:section" element={<MyProfile />} />
            <Route path="account" element={<OldAccount />} />
            <Route path="notifications" element={<MyProfile section="notifications" />} />
          </Route>
          <Route path="/app/play/:slug" element={<RequireMember><PlayPage /></RequireMember>} />
          <Route path="/app/reels" element={<RequireMember><ReelsPage /></RequireMember>} />

          <Route path="*" element={<Fallback />} />
        </Routes>
      </Suspense>
      </ToastProvider>
    </SessionProvider>
  )
}
