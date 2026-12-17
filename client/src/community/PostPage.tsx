import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { useApi } from '../lib/useApi'
import { Icon } from '../ui/Icon'
import { Empty, LoadError, useToast } from '../ui/kit'
import { ConfirmDelete, type FeedComment, type FeedPost } from './parts'
import { PostCard } from './posts'
import '../member/member.css'
import './community.css'

// One post with all its comments (the link in notifications goes here).

type PostDetail = FeedPost & { room: { slug: string; title: string; isLobby: boolean } }
type Thread = { post: PostDetail; comments: FeedComment[]; truncated: boolean }

function Back() {
  return (
    <Link to="/app/community?tab=posts" className="backlink">
      <Icon name="chevronRight" size={18} /> הקהילה
    </Link>
  )
}

export default function PostPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, error, status, loading, reload } = useApi<Thread>(`/posts/${encodeURIComponent(id)}`)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    document.title = 'פוסט · הבריחה מהמטריקס'
  }, [])

  if (loading && !data) {
    return (
      <main id="main" className="page page--narrow" aria-busy="true">
        <div className="shimmer" style={{ height: 220 }} />
        <div className="shimmer" style={{ height: 90 }} />
      </main>
    )
  }

  if (!data) {
    return (
      <main id="main" className="page page--narrow">
        <Back />
        {status === 404 ? (
          <Empty
            icon="chat"
            title="הפוסט לא נמצא"
            action={
              <Link to="/app/community?tab=posts" className="btn btn--line btn--sm">
                חזרה לקהילה
              </Link>
            }
          >
            ייתכן שהפוסט נמחק או הוסתר.
          </Empty>
        ) : (
          <LoadError message={error ?? 'משהו השתבש'} onRetry={reload} />
        )}
      </main>
    )
  }

  const deletePost = async () => {
    try {
      await api(`/posts/${data.post.id}`, { method: 'DELETE' })
      toast('הפוסט נמחק')
      setConfirm(false)
      navigate('/app/community?tab=posts', { replace: true })
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <main id="main" className="page page--narrow">
      <Back />
      <PostCard key={data.post.id} post={data.post} full initialComments={{ comments: data.comments, truncated: data.truncated }} onDelete={() => setConfirm(true)} />
      <ConfirmDelete open={confirm} what="post" onCancel={() => setConfirm(false)} onConfirm={deletePost} />
    </main>
  )
}
