import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { CoinIntro } from '../intro/CoinIntro'
import type { TrackData } from '../lib/learn'
import { useApi } from '../lib/useApi'

/** "Play" on a course: the opening sting runs while the course loads, then its next lesson starts. */
export default function PlayPage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const { data, error } = useApi<TrackData>(`/tracks/${encodeURIComponent(slug)}`)
  const [introDone, setIntroDone] = useState(false)

  useEffect(() => {
    if (!introDone) return
    if (data?.resumeLessonId) navigate(`/app/lessons/${data.resumeLessonId}`, { replace: true })
    else if (data || error) navigate(`/app/tracks/${slug}`, { replace: true })
  }, [introDone, data, error, slug, navigate])

  return introDone ? <div style={{ position: 'fixed', inset: 0, background: '#000' }} /> : <CoinIntro onDone={() => setIntroDone(true)} />
}
