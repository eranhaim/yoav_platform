import { useState, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, LoadError, Spinner, TextArea, TextField, useToast } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { formatNumber } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import './cms.css'

// Chat rooms sit in drawers, one drawer per course category. Here the team opens, renames and closes rooms.
// The lobby (no category) holds the posts feed, so it is shown but never deleted.

type Room = { id: string; slug: string; title: string; description: string | null; order: number; messageCount: number }
type Drawer = { id: string; slug: string; title: string; icon: string; rooms: Room[] }
type RoomsOut = { lobby: Room[]; drawers: Drawer[] }

/** What the dialog edits: a new room in a drawer, a room to change, or a room to delete. */
type Editing = { kind: 'new'; drawer: Drawer } | { kind: 'edit'; room: Room } | { kind: 'delete'; room: Room }

export default function RoomsAdminPage() {
  const { data, error, loading, reload } = useApi<RoomsOut>('/admin/rooms')
  const [editing, setEditing] = useState<Editing | null>(null)

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">קהילה</span>
          <h1 className="h1">חדרי צ׳אט</h1>
          <p className="muted small">לכל קטגוריה של קורסים יש מגירת חדרים. פתחו חדרים בתוך כל מגירה. מגירה בלי חדרים לא מוצגת לחברים.</p>
        </div>
      </header>

      {loading && !data ? (
        <div className="cms-loading">
          <Spinner />
        </div>
      ) : error || !data ? (
        <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
      ) : (
        <Stagger className="stack cms-drawers" gap={0.03}>
          {data.lobby.length > 0 && (
            <Rise className="card cms-drawer">
              <div className="cms-drawer__head">
                <h2 className="h3">כללי</h2>
                <span className="tiny faint">מחוץ למגירות</span>
              </div>
              {data.lobby.map((r) => (
                <RoomLine key={r.id} room={r} lobby onEdit={() => setEditing({ kind: 'edit', room: r })} />
              ))}
            </Rise>
          )}
          {data.drawers.map((d) => (
            <Rise key={d.id} className="card cms-drawer">
              <div className="cms-drawer__head">
                <h2 className="h3">{d.title}</h2>
                <span className="tiny faint">
                  {d.rooms.length ? `${formatNumber(d.rooms.length)} ${d.rooms.length === 1 ? 'חדר' : 'חדרים'}` : 'ריקה: לא מוצגת לחברים'}
                </span>
                <button type="button" className="btn btn--sm" onClick={() => setEditing({ kind: 'new', drawer: d })}>
                  <Icon name="plus" size={15} />
                  חדר חדש
                </button>
              </div>
              {d.rooms.map((r) => (
                <RoomLine key={r.id} room={r} onEdit={() => setEditing({ kind: 'edit', room: r })} onDelete={() => setEditing({ kind: 'delete', room: r })} />
              ))}
            </Rise>
          ))}
        </Stagger>
      )}

      {editing && (
        <RoomDialog
          editing={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
    </Page>
  )
}

function RoomLine({ room, lobby = false, onEdit, onDelete }: { room: Room; lobby?: boolean; onEdit: () => void; onDelete?: () => void }) {
  return (
    <div className="cms-roomline">
      <Icon name="hash" size={16} />
      <div className="grow stack cms-roomline__main">
        <span className="row row--wrap">
          <b>{room.title}</b>
          {lobby && <Badge tone="gold">פיד הפוסטים</Badge>}
        </span>
        {room.description && <span className="tiny muted">{room.description}</span>}
        <span className="tiny faint">
          {formatNumber(room.messageCount)} הודעות · <a className="cms-link" href={`/app/community/rooms/${room.slug}`} target="_blank" rel="noreferrer">פתיחה</a>
        </span>
      </div>
      <button type="button" className="btn btn--sm btn--ghost" onClick={onEdit} aria-label={`עריכת ${room.title}`}>
        <Icon name="edit" size={15} />
      </button>
      {onDelete && (
        <button type="button" className="btn btn--sm btn--ghost" onClick={onDelete} aria-label={`מחיקת ${room.title}`}>
          <Icon name="trash" size={15} />
        </button>
      )}
    </div>
  )
}

function RoomDialog({ editing, onClose, onDone }: { editing: Editing; onClose: () => void; onDone: () => void }) {
  const room = editing.kind === 'new' ? null : editing.room
  const [title, setTitle] = useState(room?.title ?? '')
  const [description, setDescription] = useState(room?.description ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      if (editing.kind === 'delete') {
        await api(`/admin/rooms/${editing.room.id}`, { method: 'DELETE' })
        toast('החדר נמחק')
      } else if (editing.kind === 'new') {
        await api('/admin/rooms', { method: 'POST', body: { categoryId: editing.drawer.id, title, description } })
        toast('החדר נפתח')
      } else {
        await api(`/admin/rooms/${editing.room.id}`, { method: 'PATCH', body: { title, description } })
        toast('החדר עודכן')
      }
      onDone()
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const heading = editing.kind === 'new' ? `חדר חדש ב${editing.drawer.title}` : editing.kind === 'edit' ? 'עריכת חדר' : 'מחיקת חדר'
  return (
    <Modal
      open
      onClose={onClose}
      title={heading}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="button" className={`btn ${editing.kind === 'delete' ? 'btn--danger' : 'btn--gold'}`} onClick={() => void submit()} disabled={busy}>
            {editing.kind === 'delete' ? 'מחיקה' : editing.kind === 'new' ? 'פתיחת החדר' : 'שמירה'}
          </button>
        </>
      }
    >
      {editing.kind === 'delete' ? (
        <p>
          למחוק את <b>{editing.room.title}</b>? {editing.room.messageCount > 0 ? `גם ${formatNumber(editing.room.messageCount)} ההודעות בחדר יימחקו. ` : ''}
          אי אפשר לבטל את הפעולה.
        </p>
      ) : (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          <TextField label="שם החדר" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} required autoFocus error={errors.title} />
          <TextArea label="תיאור קצר (לא חובה)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={240} rows={3} error={errors.description} />
        </form>
      )}
    </Modal>
  )
}
