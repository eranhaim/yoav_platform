import { auditSystem } from './audit.ts'
import { prisma } from './db.ts'
import { env } from './env.ts'
import { sendEmail } from './email.ts'
import { activeMemberIds, notify, notifyMany } from './notify.ts'
import { maintainPostMedia } from './social/media.ts'
import { storageEnabled } from './storage.ts'
import { FAILED_MESSAGE, killActiveTranscode, processVideoJob } from './video/transcode.ts'

// Background worker (a separate process): video transcoding, subscription expiry,
// event reminders and the e-mail outbox. Run one instance.

const VIDEO_POLL_MS = 5_000
const MAINTENANCE_MS = 60_000
const STUCK_JOB_MS = 3 * 3600_000
const MAX_ATTEMPTS = 3
const RENEWAL_GRACE_MS = 7 * 24 * 3600_000
const HOUR_MS = 3600_000
const OUTBOX_BATCH = 50

let stopping = false
let videoTimer: NodeJS.Timeout | null = null
let maintenanceTimer: NodeJS.Timeout | null = null
let currentJobId: string | null = null
let videoRun: Promise<void> | null = null
let maintenanceRun: Promise<void> | null = null

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').slice(0, 300)

// ───────────────────────── video ─────────────────────────

async function claimVideoJob(): Promise<{ id: string; lessonId: string } | null> {
  const rows = await prisma.$queryRaw<{ id: string; lessonId: string }[]>`
    UPDATE "VideoJob" SET status = 'RUNNING', "startedAt" = now(), attempts = attempts + 1
    WHERE id = (SELECT id FROM "VideoJob" WHERE status = 'QUEUED' ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING id, "lessonId"`
  return rows[0] ?? null
}

/** Puts an interrupted job back in the queue without spending an attempt. */
async function requeueInterrupted(jobId: string): Promise<void> {
  const job = await prisma.videoJob.findUnique({ where: { id: jobId }, select: { lessonId: true, attempts: true, status: true } })
  if (!job || job.status !== 'RUNNING') return
  await prisma.$transaction([
    prisma.videoJob.update({ where: { id: jobId }, data: { status: 'QUEUED', startedAt: null, attempts: Math.max(0, job.attempts - 1) } }),
    prisma.lesson.updateMany({ where: { id: job.lessonId, videoStatus: 'PROCESSING' }, data: { videoStatus: 'QUEUED' } }),
  ])
}

async function videoTick(): Promise<boolean> {
  const job = await claimVideoJob()
  if (!job) return false
  currentJobId = job.id
  try {
    await prisma.lesson.update({ where: { id: job.lessonId }, data: { videoStatus: 'PROCESSING' } })
    await processVideoJob(job.id)
  } catch (err) {
    if (stopping) return false
    console.error(`[video] job ${job.id} interrupted: ${errText(err)}`)
    await requeueInterrupted(job.id).catch(() => undefined)
  } finally {
    currentJobId = null
  }
  return true
}

function scheduleVideo(delay: number): void {
  if (stopping) return
  videoTimer = setTimeout(() => {
    videoRun = videoTick()
      .then((didWork) => scheduleVideo(didWork ? 0 : VIDEO_POLL_MS))
      .catch((err) => {
        console.error('[video] loop error:', errText(err))
        scheduleVideo(VIDEO_POLL_MS)
      })
      .finally(() => {
        videoRun = null
      })
  }, delay)
}

/** RUNNING jobs left behind by a crashed worker: back to the queue, or FAILED after the last attempt. */
async function recoverStuckJobs(): Promise<void> {
  const stuck = await prisma.videoJob.findMany({
    where: {
      status: 'RUNNING',
      startedAt: { lt: new Date(Date.now() - STUCK_JOB_MS) },
      ...(currentJobId ? { id: { not: currentJobId } } : {}),
    },
    select: { id: true, lessonId: true, attempts: true },
  })
  for (const job of stuck) {
    if (job.attempts >= MAX_ATTEMPTS) {
      await prisma.$transaction([
        prisma.videoJob.update({ where: { id: job.id }, data: { status: 'FAILED', error: 'stuck: no progress for 3 hours', finishedAt: new Date() } }),
        prisma.lesson.update({ where: { id: job.lessonId }, data: { videoStatus: 'FAILED', videoError: FAILED_MESSAGE } }),
      ])
      await auditSystem('video.failed', 'Lesson', job.lessonId, { jobId: job.id, attempts: job.attempts, error: 'stuck' })
    } else {
      await prisma.$transaction([
        prisma.videoJob.update({ where: { id: job.id }, data: { status: 'QUEUED', startedAt: null, error: 'stuck: re-queued' } }),
        prisma.lesson.updateMany({ where: { id: job.lessonId, videoStatus: 'PROCESSING' }, data: { videoStatus: 'QUEUED' } }),
      ])
    }
    console.warn(`[video] recovered stuck job ${job.id}`)
  }
}

// ───────────────────────── subscriptions ─────────────────────────

async function expireSubscriptions(): Promise<void> {
  const now = new Date()
  const due = await prisma.subscription.findMany({
    where: {
      OR: [
        { status: 'CANCEL_REQUESTED', accessEndsAt: { lt: now } },
        { status: 'RENEWAL_FAILED', currentPeriodEnd: { lt: new Date(now.getTime() - RENEWAL_GRACE_MS) } },
      ],
    },
    select: { id: true, userId: true, status: true, accessEndsAt: true, currentPeriodEnd: true },
    take: 500,
  })
  for (const sub of due) {
    // The status condition makes this safe against a billing webhook that changed the row meanwhile.
    const { count } = await prisma.subscription.updateMany({
      where: { id: sub.id, status: sub.status },
      data: { status: 'ENDED', accessEndsAt: sub.accessEndsAt ?? sub.currentPeriodEnd ?? now },
    })
    if (count === 0) continue
    const afterFailure = sub.status === 'RENEWAL_FAILED'
    await notify({
      userId: sub.userId,
      kind: 'billing.ended',
      title: 'המנוי שלך הסתיים',
      body: afterFailure
        ? 'לא הצלחנו לחדש את התשלום, ולכן הגישה למועדון הסתיימה. אפשר לחזור בכל עת מעמוד המנוי בפרופיל.'
        : 'תקופת המנוי הסתיימה כפי שביקשת. תודה שהיית איתנו. הדלת פתוחה כשתרצו לחזור.',
      link: '/app/me/membership',
      dedupeKey: `sub-ended:${sub.id}`,
      email: true,
    })
    await auditSystem('subscription.ended', 'Subscription', sub.id, { from: sub.status })
  }
}

// ───────────────────────── event reminders ─────────────────────────

const israelTime = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false })
const israelDay = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'long' })

async function sendEventReminders(): Promise<void> {
  const now = Date.now()
  const events = await prisma.event.findMany({
    where: { published: true, status: { in: ['SCHEDULED', 'CHANGED'] }, startsAt: { gt: new Date(now), lte: new Date(now + 24 * HOUR_MS) } },
    select: { id: true, title: true, startsAt: true, version: true },
  })
  if (events.length === 0) return

  const memberIds = await activeMemberIds()
  if (memberIds.length === 0) return
  const wanted = await prisma.user.findMany({ where: { id: { in: memberIds }, notifyEventReminders: true, disabledAt: null }, select: { id: true } })
  const userIds = wanted.map((u) => u.id)
  if (userIds.length === 0) return

  for (const ev of events) {
    // Within the last hour only the short in-app reminder goes out; before that, the day reminder with e-mail.
    const soon = ev.startsAt.getTime() - now <= HOUR_MS
    const phase = soon ? '1h' : '24h'
    const keyOf = (uid: string) => `event-reminder:${ev.id}:v${ev.version}:${phase}:${uid}`

    // Skip recipients that already have this reminder, so the minute loop does not rewrite thousands of rows.
    const existing = new Set<string>()
    for (let i = 0; i < userIds.length; i += 1000) {
      const keys = userIds.slice(i, i + 1000).map(keyOf)
      const rows = await prisma.notification.findMany({ where: { dedupeKey: { in: keys } }, select: { userId: true } })
      for (const r of rows) existing.add(r.userId)
    }
    const targets = userIds.filter((id) => !existing.has(id))
    if (targets.length === 0) continue

    const time = israelTime.format(ev.startsAt)
    const day = israelDay.format(ev.startsAt)
    await notifyMany(targets, (uid) =>
      soon
        ? {
            userId: uid,
            kind: 'event.reminder',
            title: `מתחילים בקרוב: ${ev.title}`,
            body: `השיעור החי מתחיל היום ב־${time} (שעון ישראל). הקישור לזום מחכה לך בעמוד ה-Live.`,
            link: '/app/events',
            dedupeKey: keyOf(uid),
          }
        : {
            userId: uid,
            kind: 'event.reminder',
            title: `תזכורת: ${ev.title}`,
            body: `השיעור החי מתקיים ב${day} בשעה ${time} (שעון ישראל). הקישור לזום יופיע בעמוד ה-Live.`,
            link: '/app/events',
            dedupeKey: keyOf(uid),
            email: true,
          },
    )
    console.log(`[reminders] event ${ev.id} ${phase}: ${targets.length} recipients`)
  }
}

// ───────────────────────── e-mail outbox ─────────────────────────

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function sendOutbox(): Promise<void> {
  const pending = await prisma.notification.findMany({
    where: { channel: 'EMAIL', status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: OUTBOX_BATCH,
    select: { id: true, title: true, body: true, link: true, user: { select: { email: true, disabledAt: true } } },
  })
  for (const n of pending) {
    if (stopping) return
    if (n.user.disabledAt) {
      await prisma.notification.update({ where: { id: n.id }, data: { status: 'FAILED', error: 'user disabled' } })
      continue
    }
    try {
      await sendEmail({ to: n.user.email, subject: n.title, title: n.title, body: n.body, link: n.link ?? undefined })
      await prisma.notification.update({ where: { id: n.id }, data: { status: 'SENT', sentAt: new Date(), error: null } })
    } catch (err) {
      await prisma.notification.update({ where: { id: n.id }, data: { status: 'FAILED', error: errText(err) } })
    }
    // Stay under the provider's rate limit.
    if (env.EMAIL_MODE === 'live') await pause(600)
  }
}

// ───────────────────────── loop ─────────────────────────

const MAINTENANCE_TASKS: [string, () => Promise<void>][] = [
  ['stuck jobs', recoverStuckJobs],
  ['subscriptions', expireSubscriptions],
  ['reminders', sendEventReminders],
  ['outbox', sendOutbox],
  ['post media', maintainPostMedia],
]

async function maintenance(): Promise<void> {
  for (const [name, task] of MAINTENANCE_TASKS) {
    if (stopping) return
    try {
      await task()
    } catch (err) {
      console.error(`[worker] ${name} failed:`, errText(err))
    }
  }
}

function runMaintenance(): void {
  if (stopping || maintenanceRun) return
  maintenanceRun = maintenance().finally(() => {
    maintenanceRun = null
  })
}

async function shutdown(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  console.log(`[worker] ${signal}: stopping`)
  if (videoTimer) clearTimeout(videoTimer)
  if (maintenanceTimer) clearInterval(maintenanceTimer)
  const jobId = currentJobId
  killActiveTranscode()
  const settle = Promise.allSettled([videoRun, maintenanceRun].filter((p): p is Promise<void> => p !== null))
  await Promise.race([settle, pause(10_000)])
  if (jobId) await requeueInterrupted(jobId).catch((err) => console.error('[worker] requeue failed:', errText(err)))
  await prisma.$disconnect().catch(() => undefined)
  process.exit(0)
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('unhandledRejection', (err) => console.error('[worker] unhandled rejection:', errText(err)))

console.log(`[worker] started (email: ${env.EMAIL_MODE}, transcode threads: ${env.TRANSCODE_THREADS})`)
if (storageEnabled) scheduleVideo(0)
else console.warn('[worker] file storage is not configured (S3_*): video jobs are skipped')
runMaintenance()
maintenanceTimer = setInterval(runMaintenance, MAINTENANCE_MS)
