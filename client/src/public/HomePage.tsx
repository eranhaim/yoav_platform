import { lazy, useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { fetchLaunch, type Launch, type LaunchState } from '../lib/launch'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import Teaser from './Teaser'

const Landing = lazy(() => import('./Landing'))

/** "/waiting": the countdown to the launch, at its own address. After the reveal it leads to "/". */
export function WaitingPage() {
  const [launch, setLaunch] = useState<Launch | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetchLaunch().then(setLaunch, () => setFailed(true))
  }, [])
  if (failed) return <ScreenMessage title="אין חיבור לשרת">נסו לרענן את העמוד.</ScreenMessage>
  if (!launch) return <ScreenLoading />
  return launch.state === 'TEASER' ? <Teaser launch={launch} /> : <Navigate to="/" replace />
}

/** "/" shows the teaser until the admin opens the reveal, then the landing page. */
export default function HomePage({ force }: { force?: LaunchState }) {
  const [launch, setLaunch] = useState<Launch | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetchLaunch()
      .then((l) =>
        // Development preview of the teaser: a launch date 9 days ahead.
        setLaunch(force ? { ...l, state: force, launchAt: new Date(Date.now() + 9 * 86_400_000 + 5_025_000).toISOString() } : l),
      )
      .catch(() => setFailed(true))
  }, [force])
  if (failed) return <ScreenMessage title="אין חיבור לשרת">נסו לרענן את העמוד.</ScreenMessage>
  if (!launch) return <ScreenLoading />
  return launch.state === 'TEASER' ? <Teaser launch={launch} preview={!!force} /> : <Landing launch={launch} preview={!!force} />
}
