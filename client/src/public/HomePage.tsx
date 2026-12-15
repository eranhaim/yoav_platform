import { lazy, useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { fetchLaunch, type Launch, type LaunchState } from '../lib/launch'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import Teaser from './Teaser'

const Landing = lazy(() => import('./Landing'))

function useLaunchOnce(force?: LaunchState) {
  const [launch, setLaunch] = useState<Launch | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetchLaunch()
      .then((l) =>
        // Development preview: a launch date 9 days ahead.
        setLaunch(force ? { ...l, state: force, launchAt: new Date(Date.now() + 9 * 86_400_000 + 5_025_000).toISOString() } : l),
      )
      .catch(() => setFailed(true))
  }, [force])
  return { launch, failed }
}

/** "/waiting": the countdown to the launch, at its own address. After the reveal it leads to "/". */
export function WaitingPage({ force }: { force?: LaunchState }) {
  const { launch, failed } = useLaunchOnce(force)
  if (failed) return <ScreenMessage title="אין חיבור לשרת">נסו לרענן את העמוד.</ScreenMessage>
  if (!launch) return <ScreenLoading />
  return launch.state === 'TEASER' ? <Teaser launch={launch} preview={!!force} /> : <Navigate to="/" replace />
}

/** "/": the main page (the class catalog) in every launch state. The countdown is at "/waiting". */
export default function HomePage({ force }: { force?: LaunchState }) {
  const { launch, failed } = useLaunchOnce(force)
  if (failed) return <ScreenMessage title="אין חיבור לשרת">נסו לרענן את העמוד.</ScreenMessage>
  if (!launch) return <ScreenLoading />
  return <Landing launch={launch} preview={!!force} />
}
