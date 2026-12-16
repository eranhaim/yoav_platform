import { prisma } from '../db.ts'
import { getVideo, guidOf, isBunnyPrefix, stateOf } from './bunny.ts'

const FAILED = 'עיבוד הווידאו נכשל. נסו להעלות שוב.'

/**
 * Reads the video's state from Bunny and copies it to the lesson.
 * The update matches the prefix too, so a newer upload is never overwritten by an older video's state.
 */
export async function syncBunnyLesson(lessonId: string, prefix: string): Promise<void> {
  if (!isBunnyPrefix(prefix)) return
  const video = await getVideo(guidOf(prefix))
  const where = { id: lessonId, videoPrefix: prefix }
  if (!video) {
    await prisma.lesson.updateMany({ where, data: { videoStatus: 'FAILED', videoError: 'הסרטון לא נמצא אצל ספק הווידאו. העלו אותו שוב.' } })
    return
  }
  const state = stateOf(video)
  if (state === 'READY') {
    await prisma.lesson.updateMany({ where, data: { videoStatus: 'READY', videoError: null, durationSec: video.length > 0 ? Math.round(video.length) : undefined } })
  } else if (state === 'FAILED') {
    await prisma.lesson.updateMany({ where, data: { videoStatus: 'FAILED', videoError: FAILED } })
  } else {
    await prisma.lesson.updateMany({ where: { ...where, videoStatus: { not: 'PROCESSING' } }, data: { videoStatus: 'PROCESSING', videoError: null } })
  }
}
