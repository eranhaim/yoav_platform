import { prisma } from '../db.ts'
import { getVideo, stateOf } from './bunny.ts'

/** The longest reel, in seconds (a short vertical video, like an Instagram reel). */
export const REEL_MAX_SEC = 180

/**
 * Reads the reel's video state from Bunny and copies it to the reel.
 * Bunny's state is the truth; the webhook body is only a hint.
 */
export async function syncBunnyReel(reelId: string, guid: string): Promise<void> {
  const video = await getVideo(guid)
  const where = { id: reelId, videoGuid: guid }
  if (!video) {
    await prisma.reel.updateMany({ where, data: { status: 'FAILED', videoError: 'הסרטון לא נמצא אצל ספק הווידאו. העלו אותו שוב.' } })
    return
  }
  const state = stateOf(video)
  const durationSec = video.length > 0 ? Math.round(video.length) : null
  if (durationSec && durationSec > REEL_MAX_SEC + 2) {
    await prisma.reel.updateMany({ where, data: { status: 'FAILED', durationSec, videoError: 'הריל ארוך מ-3 דקות. קצרו אותו והעלו שוב.' } })
    return
  }
  if (state === 'READY') {
    await prisma.reel.updateMany({ where, data: { status: 'READY', videoError: null, durationSec } })
  } else if (state === 'FAILED') {
    await prisma.reel.updateMany({ where, data: { status: 'FAILED', videoError: 'עיבוד הווידאו נכשל. נסו להעלות שוב.' } })
  } else if (state === 'PROCESSING') {
    await prisma.reel.updateMany({ where: { ...where, status: { not: 'PROCESSING' } }, data: { status: 'PROCESSING', videoError: null } })
  }
}
