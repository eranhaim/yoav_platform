import { useEffect, useState } from 'react'
import { PageLoading } from '../../components/ui'
import { fetchLaunch, type Launch } from '../../lib/launch'
import { ThemedOffer, ThemedTeaser } from '../../theme/Themed'

/** "/" shows the teaser until the admin opens the reveal, then the offer page. Both follow the chosen theme. */
export default function HomePage() {
  const [launch, setLaunch] = useState<Launch | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetchLaunch()
      .then(setLaunch)
      .catch(() => setFailed(true))
  }, [])
  if (failed) return <div className="page-loading muted">אין חיבור לשרת. נסו לרענן.</div>
  if (!launch) return <PageLoading />
  return launch.state === 'TEASER' ? <ThemedTeaser launch={launch} /> : <ThemedOffer />
}
