import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, relative, sep } from 'node:path'
import { auditSystem } from '../audit.ts'
import { prisma } from '../db.ts'
import { env } from '../env.ts'
import { deleteObjects, downloadToFile, listObjects, putFile } from '../storage.ts'

// One upload → one HLS ladder (H.264 + AAC, 6 s segments) + a poster.
// Output: lessons/{lessonId}/hls/{jobId}/{master.m3u8, poster.jpg, vN/index.m3u8, vN/seg_XXXXX.ts}

const MAX_ATTEMPTS = 3
const SEGMENT_SEC = 6
export const FAILED_MESSAGE = 'עיבוד הווידאו נכשל. נסו להעלות שוב.'

type Rung = { h: number; v: string; max: string; buf: string; a: string }

const LADDER: Rung[] = [
  { h: 1080, v: '5000k', max: '5350k', buf: '7500k', a: '128k' },
  { h: 720, v: '2800k', max: '3000k', buf: '4200k', a: '128k' },
  { h: 480, v: '1400k', max: '1500k', buf: '2100k', a: '96k' },
]

type Probe = { duration: number; width: number; height: number; fps: number; hasAudio: boolean }

let activeChild: ChildProcess | null = null
let aborted = false

/** Stops the running ffmpeg (graceful shutdown). The worker puts the job back in the queue. */
export function killActiveTranscode(): void {
  aborted = true
  if (activeChild && activeChild.exitCode === null) activeChild.kill('SIGKILL')
}

class AbortedError extends Error {}
/** A failure that a retry cannot fix (missing source, not a video). */
class PermanentError extends Error {}

function run(cmd: string, args: string[], cwd?: string): Promise<{ stdout: string; stderrTail: string }> {
  return new Promise((resolve, reject) => {
    if (aborted) return reject(new AbortedError('aborted'))
    const child = spawn(cmd, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    activeChild = child
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      stdout += d
    })
    child.stderr.setEncoding('utf8').on('data', (d: string) => {
      stderr = (stderr + d).slice(-4000)
    })
    child.on('error', (err) => {
      activeChild = null
      reject(err)
    })
    child.on('close', (code) => {
      activeChild = null
      if (aborted) return reject(new AbortedError('aborted'))
      if (code === 0) resolve({ stdout, stderrTail: stderr })
      else reject(new Error(`${cmd} exited with ${code}: ${stderr.trim().split(/\r?\n/).slice(-4).join(' | ')}`))
    })
  })
}

function parseRate(rate: unknown): number {
  if (typeof rate !== 'string') return 0
  const [n, d] = rate.split('/').map(Number)
  if (!n || !Number.isFinite(n)) return 0
  return d ? n / d : n
}

type ProbeStream = {
  codec_type?: string
  width?: number
  height?: number
  r_frame_rate?: string
  avg_frame_rate?: string
  tags?: { rotate?: string }
  side_data_list?: { rotation?: number }[]
}

async function probe(file: string): Promise<Probe> {
  let stdout: string
  try {
    stdout = (await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])).stdout
  } catch (err) {
    if (err instanceof AbortedError) throw err
    throw new PermanentError(`not a readable video (${err instanceof Error ? err.message.split(': ').pop() : 'ffprobe failed'})`)
  }
  const data = JSON.parse(stdout) as { format?: { duration?: string }; streams?: ProbeStream[] }
  const streams = data.streams ?? []
  const video = streams.find((s) => s.codec_type === 'video')
  if (!video?.width || !video.height) throw new PermanentError('no video stream in the upload')
  const rotation = Number(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0)
  const turned = Math.abs(rotation) % 180 === 90
  const duration = Number(data.format?.duration ?? 0)
  if (!Number.isFinite(duration) || duration <= 0) throw new PermanentError('could not read the video duration')
  return {
    duration,
    // ffmpeg auto-rotates, so the displayed size is what counts.
    width: turned ? video.height : video.width,
    height: turned ? video.width : video.height,
    fps: parseRate(video.avg_frame_rate) || parseRate(video.r_frame_rate) || 30,
    hasAudio: streams.some((s) => s.codec_type === 'audio'),
  }
}

function pickLadder(height: number): Rung[] {
  const rungs = LADDER.filter((r) => r.h <= height)
  if (rungs.length > 0) return rungs
  const low = LADDER[LADDER.length - 1]!
  return [{ ...low, h: Math.max(2, height - (height % 2)) }]
}

function ffmpegArgs(source: string, info: Probe, rungs: Rung[]): string[] {
  const n = rungs.length
  const split = `[0:v]split=${n}${rungs.map((_, i) => `[s${i}]`).join('')}`
  const scales = rungs.map((r, i) => `[s${i}]scale=-2:${r.h}[v${i}]`).join(';')
  const gop = Math.max(1, Math.round((info.fps > 0 && info.fps <= 120 ? info.fps : 30) * SEGMENT_SEC))

  const args = ['-hide_banner', '-nostdin', '-y', '-loglevel', 'warning', '-i', source, '-filter_complex', `${split};${scales}`]
  for (let i = 0; i < n; i++) {
    args.push('-map', `[v${i}]`)
    if (info.hasAudio) args.push('-map', '0:a:0')
  }
  args.push(
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
    '-g', String(gop), '-keyint_min', String(gop),
    '-force_key_frames', `expr:gte(t,n_forced*${SEGMENT_SEC})`, '-sc_threshold', '0',
  )
  rungs.forEach((r, i) => {
    args.push(`-b:v:${i}`, r.v, `-maxrate:v:${i}`, r.max, `-bufsize:v:${i}`, r.buf)
  })
  if (info.hasAudio) {
    args.push('-c:a', 'aac', '-ac', '2', '-ar', '48000')
    rungs.forEach((r, i) => {
      args.push(`-b:a:${i}`, r.a)
    })
  }
  const streamMap = rungs.map((_, i) => (info.hasAudio ? `v:${i},a:${i}` : `v:${i}`)).join(' ')
  args.push(
    '-threads', String(env.TRANSCODE_THREADS),
    '-f', 'hls', '-hls_time', String(SEGMENT_SEC), '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments',
    '-hls_segment_filename', 'v%v/seg_%05d.ts', '-master_pl_name', 'master.m3u8',
    '-var_stream_map', streamMap, 'v%v/index.m3u8',
  )
  return args
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name))
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]!
      await fn(item)
    }
  })
  await Promise.all(lanes)
}

/** Uploads segments and the poster first, then variant playlists, then the master last. */
async function uploadOutput(outDir: string, prefix: string): Promise<void> {
  const files = await listFiles(outDir)
  const keyOf = (file: string) => `${prefix}/${relative(outDir, file).split(sep).join('/')}`
  const media = files.filter((f) => !f.endsWith('.m3u8'))
  const variants = files.filter((f) => f.endsWith('.m3u8') && relative(outDir, f) !== 'master.m3u8')
  const master = files.find((f) => relative(outDir, f) === 'master.m3u8')
  if (!master) throw new Error('ffmpeg wrote no master playlist')

  await pool(media, 6, async (file) => {
    const ext = extname(file)
    if (ext === '.ts') await putFile(keyOf(file), file, 'video/mp2t')
    else if (ext === '.jpg') await putFile(keyOf(file), file, 'image/jpeg', 'private, max-age=86400')
  })
  await pool(variants, 6, (file) => putFile(keyOf(file), file, 'application/vnd.apple.mpegurl', 'private, max-age=60'))
  await putFile(keyOf(master), master, 'application/vnd.apple.mpegurl', 'private, max-age=60')
}

async function deletePrefix(prefix: string): Promise<void> {
  const root = prefix.endsWith('/') ? prefix : `${prefix}/`
  for await (const page of listObjects(root)) {
    if (page.length > 0) await deleteObjects(page.map((o) => o.key))
  }
}

function shortError(err: unknown): string {
  const status = (err as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode
  const base = err instanceof Error ? (err.message && err.message !== err.name ? err.message : err.name) : String(err)
  const text = status ? `${base} (storage status ${status})` : base
  return text.replace(/\s+/g, ' ').slice(0, 500)
}

async function handleFailure(jobId: string, lessonId: string, prefix: string, err: unknown): Promise<void> {
  const error = shortError(err)
  console.error(`[video] job ${jobId} failed: ${error}`)
  await deletePrefix(prefix).catch(() => undefined)
  const job = await prisma.videoJob.findUnique({ where: { id: jobId }, select: { attempts: true } })
  if (!job) return
  if (job.attempts < MAX_ATTEMPTS && !(err instanceof PermanentError)) {
    await prisma.$transaction([
      prisma.videoJob.update({ where: { id: jobId }, data: { status: 'QUEUED', error, startedAt: null } }),
      prisma.lesson.updateMany({ where: { id: lessonId, videoStatus: 'PROCESSING' }, data: { videoStatus: 'QUEUED' } }),
    ])
    return
  }
  await prisma.$transaction([
    prisma.videoJob.update({ where: { id: jobId }, data: { status: 'FAILED', error, finishedAt: new Date() } }),
    prisma.lesson.update({ where: { id: lessonId }, data: { videoStatus: 'FAILED', videoError: FAILED_MESSAGE } }),
  ])
  await auditSystem('video.failed', 'Lesson', lessonId, { jobId, attempts: job.attempts, error: error.slice(0, 200) })
}

/**
 * Transcodes one claimed job (status RUNNING). Handles its own failures (retry or FAILED).
 * Throws only when killActiveTranscode() stopped it; the caller then puts the job back in the queue.
 */
export async function processVideoJob(jobId: string): Promise<void> {
  const job = await prisma.videoJob.findUnique({ where: { id: jobId }, select: { id: true, lessonId: true, sourceKey: true, createdAt: true } })
  if (!job) return
  const prefix = `lessons/${job.lessonId}/hls/${job.id}`

  // A newer upload for the same lesson makes this one obsolete.
  const newer = await prisma.videoJob.findFirst({
    where: { lessonId: job.lessonId, id: { not: job.id }, createdAt: { gt: job.createdAt }, status: { in: ['QUEUED', 'RUNNING', 'DONE'] } },
    select: { status: true },
  })
  if (newer) {
    await prisma.$transaction([
      prisma.videoJob.update({ where: { id: job.id }, data: { status: 'FAILED', error: 'superseded by a newer upload', finishedAt: new Date() } }),
      prisma.lesson.updateMany({
        where: { id: job.lessonId, videoStatus: 'PROCESSING' },
        data: { videoStatus: newer.status === 'DONE' ? 'READY' : 'QUEUED' },
      }),
    ])
    return
  }

  const dir = join(tmpdir(), 'mx-video', job.id)
  const outDir = join(dir, 'out')
  const started = Date.now()
  try {
    await rm(dir, { recursive: true, force: true })
    await mkdir(outDir, { recursive: true })
    const source = join(dir, `source${extname(job.sourceKey).slice(0, 8) || '.bin'}`)
    try {
      await downloadToFile(job.sourceKey, source)
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
      if (status === 404 || (err as Error).name === 'NoSuchKey') throw new PermanentError('source upload not found')
      throw err
    }

    const info = await probe(source)
    const rungs = pickLadder(info.height)
    console.log(`[video] job ${job.id}: ${info.width}x${info.height} ${info.duration.toFixed(1)}s → ${rungs.map((r) => `${r.h}p`).join('/')}`)

    await run('ffmpeg', ffmpegArgs(source, info, rungs), outDir)
    const at = Math.min(3, info.duration * 0.1).toFixed(2)
    await run(
      'ffmpeg',
      ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-ss', at, '-i', source, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '3', 'poster.jpg'],
      outDir,
    )

    await uploadOutput(outDir, prefix)

    const previous = await prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({ where: { id: job.lessonId }, select: { videoPrefix: true } })
      await tx.lesson.update({
        where: { id: job.lessonId },
        data: { videoStatus: 'READY', videoPrefix: prefix, durationSec: Math.round(info.duration), videoError: null },
      })
      await tx.videoJob.update({ where: { id: job.id }, data: { status: 'DONE', finishedAt: new Date(), error: null } })
      return lesson?.videoPrefix ?? null
    })
    console.log(`[video] job ${job.id} done in ${Math.round((Date.now() - started) / 1000)}s`)

    // The source upload stays (a re-transcode needs no new upload). The old ladder goes.
    if (previous && previous !== prefix) await deletePrefix(previous).catch((e) => console.warn('[video] old ladder cleanup failed', shortError(e)))
  } catch (err) {
    if (err instanceof AbortedError) {
      await deletePrefix(prefix).catch(() => undefined)
      throw err
    }
    await handleFailure(job.id, job.lessonId, prefix, err).catch((e) => console.error('[video] failure handling failed', shortError(e)))
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
