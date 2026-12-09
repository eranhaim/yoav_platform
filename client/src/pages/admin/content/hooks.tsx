import { useEffect, useState, type ReactNode } from 'react'
import { Modal } from '../../../components/Modal'
import { Spinner, useToast } from '../../../components/ui'
import { errorMessage } from '../../../lib/api'

// ---------- Confirm dialog ----------

export type ConfirmRequest = {
  title: string
  body: ReactNode
  label: string
  tone?: 'gold' | 'danger'
  /** Throws to keep the dialog open (the error shows as a toast). */
  run: () => Promise<unknown>
}

/** One confirm dialog per page: ask({...}) opens it; render the returned element once. */
export function useConfirm(): [(request: ConfirmRequest) => void, ReactNode] {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const close = () => {
    if (!busy) setRequest(null)
  }
  const go = async () => {
    if (!request) return
    setBusy(true)
    try {
      await request.run()
      setRequest(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const element = (
    <Modal
      open={!!request}
      onClose={close}
      title={request?.title ?? ''}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={close} disabled={busy}>
            ביטול
          </button>
          <button type="button" className={`btn ${request?.tone === 'gold' ? 'btn--gold' : 'btn--danger'}`} onClick={() => void go()} disabled={busy}>
            {busy && <Spinner small label="מבצע" />}
            {request?.label}
          </button>
        </>
      }
    >
      <div className="cms-confirm">{request?.body}</div>
    </Modal>
  )
  return [setRequest, element]
}

/** Warns before the tab closes while work (an upload) is still running. */
export function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [active])
}
