// Response shapes of the learning API (server/src/routes/learn.ts).

export type ContentStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED'
export type VideoStatus = 'NONE' | 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED'
export type EventStatus = 'SCHEDULED' | 'CHANGED' | 'CANCELLED' | 'ENDED' | 'RECORDING_AVAILABLE'

export type InstructorRef = { id: string; displayName: string; headline: string | null; photoUrl?: string | null }
export type CategoryRef = { slug: string; title: string }
export type Category = CategoryRef & { icon: string; count: number }

export type LiveEvent = {
  id: string
  title: string
  description: string | null
  startsAt: string
  endsAt: string
  joinOpensAt: string
  durationMin: number
  status: EventStatus
  version: number
  hasJoinLink: boolean
  track: { slug: string; title: string; coverUrl?: string | null } | null
  category?: CategoryRef | null
  instructor: InstructorRef | null
  recordingUrl: string | null
}

/** A host on the Live page: a published instructor and the categories they teach in. */
export type LiveHost = { id: string; displayName: string; headline: string | null; photoUrl: string | null; categories: string[] }
/** GET /live: what is on now and next; "viewers" counts the people who joined from the platform. */
export type LiveData = {
  serverNow: string
  events: (LiveEvent & { viewers: number })[]
  categories: { slug: string; title: string; icon: string }[]
  hosts: LiveHost[]
}

/** The lesson I watched last and did not finish (GET /continue, and "continue" in GET /today). */
export type ContinueLesson = {
  lessonId: string
  title: string
  trackTitle: string
  trackSlug: string
  trackCoverUrl: string | null
  moduleTitle: string
  positionSec: number
  watchedPct: number
  durationSec: number | null
  poster: string | null
}

export type TodayData = {
  firstName: string
  continue: ContinueLesson | null
  startHere: { lessonId: string; title: string; durationSec: number | null; trackTitle: string; trackSlug: string } | null
  nextEvent: {
    id: string
    title: string
    startsAt: string
    endsAt: string
    durationMin: number
    status: EventStatus
    trackTitle: string | null
    hasJoinLink: boolean
  } | null
  newLessons: {
    id: string
    title: string
    durationSec: number | null
    hasVideo: boolean
    moduleTitle: string
    trackTitle: string
    trackSlug: string
    watchedPct: number
  }[]
  tracks: { slug: string; title: string; subtitle: string | null; status: ContentStatus; lessonCount: number; doneCount: number; progressPct: number; started: boolean }[]
}

export type TrackListItem = {
  id: string
  slug: string
  title: string
  subtitle: string | null
  description: string | null
  status: ContentStatus
  coverUrl: string | null
  category: CategoryRef | null
  createdAt: string
  instructors: InstructorRef[]
  moduleCount: number
  lessonCount: number
  doneCount: number
  totalDurationSec: number
  progressPct: number
  started: boolean
}
export type TracksData = { categories: Category[]; tracks: TrackListItem[] }

/** A course counts as new for three weeks. */
export const isNew = (t: Pick<TrackListItem, 'createdAt'>) => Date.now() - new Date(t.createdAt).getTime() < 21 * 86_400_000
/** A course with up to four lessons is a short course. */
export const isShort = (t: Pick<TrackListItem, 'lessonCount'>) => t.lessonCount <= 4

export type TrackLesson = {
  id: string
  title: string
  status: ContentStatus
  durationSec: number | null
  hasVideo: boolean
  videoStatus: VideoStatus
  watchedPct: number
  positionSec: number
  completedAt: string | null
}

export type TrackData = {
  track: { id: string; slug: string; title: string; subtitle: string | null; description: string | null; status: ContentStatus; coverUrl: string | null; category: CategoryRef | null }
  instructors: InstructorRef[]
  summary: { moduleCount: number; lessonCount: number; doneCount: number; totalDurationSec: number; progressPct: number; startedAt: boolean }
  resumeLessonId: string | null
  modules: { id: string; title: string; description: string | null; status: ContentStatus; lessons: TrackLesson[] }[]
  events: LiveEvent[]
}

export type LessonData = {
  lesson: { id: string; title: string; description: string | null; helperText: string | null; durationSec: number | null; status: ContentStatus; publishAt: string | null }
  track: { id: string; slug: string; title: string; coverUrl: string | null } | null
  module: { id: string; title: string; index: number } | null
  instructor: InstructorRef | null
  siblings: { id: string; title: string; durationSec: number | null; hasVideo: boolean; watchedPct: number; completedAt: string | null }[]
  position: { index: number; total: number } | null
  prev: { id: string; title: string } | null
  next: { id: string; title: string } | null
  assets: { id: string; name: string; mimeType: string; sizeBytes: number }[]
  progress: { positionSec: number; watchedPct: number; completedAt: string | null }
  video: { status: VideoStatus; src: string | null; poster: string | null }
}

export type EventsData = { events: LiveEvent[]; page: number; hasMore: boolean; serverNow: string }

export type InstructorData = {
  instructor: { id: string; displayName: string; headline: string | null; bio: string | null; photoUrl: string | null; published: boolean }
  tracks: { slug: string; title: string; subtitle: string | null; status: ContentStatus; lessonCount: number; totalDurationSec: number; progressPct: number }[]
  events: LiveEvent[]
  /** Reels the members can watch. */
  reelCount?: number
  /** The viewer is this creator (sees the way to the creator studio). */
  isMe?: boolean
}

export type SearchData = {
  tracks: { slug: string; title: string; subtitle: string | null }[]
  lessons: { id: string; title: string; durationSec: number | null; moduleTitle: string; trackTitle: string; trackSlug: string }[]
}

/** Watched share from which a lesson shows as "נצפה". */
export const WATCHED_PCT = 85

/** The public catalog (GET /api/catalog): what a visitor may see before joining. */
export type CatalogTrack = Pick<TrackListItem, 'id' | 'slug' | 'title' | 'subtitle' | 'coverUrl' | 'category' | 'createdAt' | 'lessonCount' | 'totalDurationSec'> & {
  instructors: InstructorRef[]
}
export type PublicCatalog = { categories: Category[]; tracks: CatalogTrack[] }
