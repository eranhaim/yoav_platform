import { Router } from 'express'
import { prisma } from '../db.ts'
import { formRateLimit } from '../http.ts'
import { bunnyEnabled, bunnyPrefix, isGuid } from '../video/bunny.ts'
import { syncBunnyLesson } from '../video/bunny-sync.ts'
import { syncPostVideo } from '../social/media.ts'
import { syncBunnyReel } from '../video/bunny-reels.ts'
import { syncProductVideo } from './market.ts'

// Bunny Stream calls this when a video's state changes. The body is not signed, so it is only a hint:
// the state itself is read again from the Bunny API before anything changes.
export const router = Router()

router.post('/webhooks/bunny', formRateLimit(600, 10), async (req, res) => {
  if (!bunnyEnabled) {
    res.status(404).json({ error: 'לא נמצא' })
    return
  }
  let guid = ''
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : ''
    guid = String((JSON.parse(raw) as { VideoGuid?: unknown }).VideoGuid ?? '')
  } catch {
    // Not JSON: nothing to do.
  }
  if (!isGuid(guid)) {
    res.json({ received: true })
    return
  }
  const prefix = bunnyPrefix(guid)
  const lesson = await prisma.lesson.findFirst({ where: { videoPrefix: prefix }, select: { id: true } })
  if (lesson) await syncBunnyLesson(lesson.id, prefix)
  else {
    // Reels, post videos and product videos keep the bare guid.
    const reel = await prisma.reel.findUnique({ where: { videoGuid: guid }, select: { id: true } })
    if (reel) await syncBunnyReel(reel.id, guid)
    else if (!(await syncProductVideo(guid))) await syncPostVideo(guid)
  }
  res.json({ received: true })
})
