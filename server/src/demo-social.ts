import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { hashPassword } from './auth/password.ts'
import { prisma } from './db.ts'
import { AVATAR_PATH, avatarKeyOf } from './routes/media.ts'
import { deleteMediaFiles } from './social/media.ts'
import { deleteObject, putObject, storageEnabled } from './storage.ts'
import { bunnyEnabled, createVideo, uploadVideo } from './video/bunny.ts'

// Demo members for the community, so the team sees the feed, the profiles, likes and comments
// with content before launch. Run in the api container:
//   node dist/demo-social.js seed <folder with the demo images>
//   node dist/demo-social.js remove
// Demo members have "(דמו)" in their name, an address at demo.invalid, a password nobody knows,
// no e-mails, and a free subscription (provider "demo", price 0) that opens the community.
// "remove" deletes them with all they posted, their files and their videos.

const EMAIL_PREFIX = 'demo-social-'
const EMAIL_DOMAIN = '@demo.invalid'
const DEMO_MARK = ' (דמו)'

type Key = 'noa' | 'itai' | 'maya' | 'daniel' | 'shira' | 'omer'

const MEMBERS: { key: Key; name: string; avatar: string | null }[] = [
  { key: 'noa', name: 'נועה לוי', avatar: 'avatar1.jpg' },
  { key: 'itai', name: 'איתי כהן', avatar: 'avatar2.jpg' },
  { key: 'maya', name: 'מאיה פרץ', avatar: 'avatar3.jpg' },
  { key: 'daniel', name: 'דניאל אברהם', avatar: 'avatar4.jpg' },
  { key: 'shira', name: 'שירה מזרחי', avatar: null }, // no photo: shows the initials
  { key: 'omer', name: 'עומר ביטון', avatar: 'avatar5.jpg' },
]

type DemoPost = {
  by: Key
  hoursAgo: number
  body: string
  images?: string[]
  video?: string
  likes: Key[]
  comments: [Key, string][]
}

const POSTS: DemoPost[] = [
  {
    by: 'omer',
    hoursAgo: 70,
    body: [
      'שלושה הרגלים קטנים שעשו לי את השנה:',
      '',
      '1. קם חצי שעה לפני כולם. בלי טלפון, רק קפה ומחברת.',
      '2. רושם כל הוצאה באותו יום. לא כדי להגביל את עצמי, אלא כדי לדעת לאן הכסף הולך.',
      '3. עשרים דקות קריאה לפני השינה. ספר אמיתי, לא מסך.',
      '',
      'אף אחד מהם לא דרמטי, אבל אחרי כמה חודשים ההבדל מורגש. הכי חשוב זה להתחיל קטן ולא לוותר אחרי שבוע.',
      'מה ההרגל שהכי עזר לכם?',
    ].join('\n'),
    likes: ['noa', 'itai', 'maya', 'daniel'],
    comments: [
      ['itai', 'הקטע של עשרים דקות קריאה עובד גם אצלי. תודה ששיתפת!'],
      ['noa', 'שמרתי את זה 🙏'],
      ['omer', 'בכיף! העיקר להתחיל קטן'],
    ],
  },
  {
    by: 'maya',
    hoursAgo: 66,
    body: 'סוף שבוע בצפון. שקט, ירוק, ובלי טלפון 🌿',
    images: ['mountains.jpg', 'forest.jpg', 'lake.jpg'],
    likes: ['noa', 'itai', 'daniel', 'shira', 'omer'],
    comments: [
      ['shira', 'וואו, איפה זה?'],
      ['maya', 'ליד הכנרת, שווה את הנסיעה'],
      ['daniel', 'התמונה השנייה מטורפת'],
    ],
  },
  {
    by: 'itai',
    hoursAgo: 48,
    body: 'שאלה לקהילה: איך אתם שומרים על קצב לימוד קבוע אחרי יום עבודה ארוך? מחפש טיפים פרקטיים.',
    likes: ['omer', 'maya'],
    comments: [
      ['omer', 'אני קובע שעה קבועה ביומן, כמו פגישה. 30 דקות וזהו.'],
      ['noa', 'אני לומדת בבוקר לפני העבודה. בערב כבר אין לי כוח 😅'],
      ['maya', 'שיעור אחד ביום, בלי לחץ. זה מצטבר.'],
      ['itai', 'תודה לכולם, אנסה את הקטע של היומן'],
    ],
  },
  {
    by: 'noa',
    hoursAgo: 42,
    body: 'התחלתי את הבוקר עם שיעור ראשון וקפה מול הזריחה. יאללה, יוצאים לדרך ☀️',
    images: ['sunrise.jpg'],
    likes: ['itai', 'maya', 'daniel', 'shira', 'omer'],
    comments: [
      ['maya', 'בוקר טוב! איזה נוף'],
      ['daniel', 'בהצלחה 💪'],
    ],
  },
  {
    by: 'daniel',
    hoursAgo: 32,
    body: 'קצת שקט לסיום היום 🌅',
    video: 'demo-video.mp4',
    likes: ['noa', 'shira', 'omer'],
    comments: [
      ['noa', 'מרגיע'],
      ['shira', 'אהבתי'],
    ],
  },
  {
    by: 'shira',
    hoursAgo: 24,
    body: 'כמה רגעים מהשבוע האחרון',
    images: ['flowers.jpg', 'aurora.jpg', 'waves.jpg', 'peaks.jpg', 'bokeh.jpg'],
    likes: ['noa', 'itai', 'maya', 'omer'],
    comments: [
      ['omer', 'איזה צבעים!'],
      ['itai', 'התמונה הראשונה 👌'],
    ],
  },
  {
    by: 'daniel',
    hoursAgo: 14,
    body: 'העיר בלילה מהמרפסת. מי עוד ער עכשיו?',
    images: ['city.jpg', 'sunset-sea.jpg'],
    likes: ['noa', 'shira', 'maya'],
    comments: [
      ['noa', 'הנוף הזה לא נמאס אף פעם'],
      ['shira', 'אני! 🙋‍♀️'],
    ],
  },
  {
    by: 'noa',
    hoursAgo: 5,
    body: 'מישהו מגיע למפגש הלייב הבא? אשמח להכיר עוד אנשים מהקהילה 🙌',
    likes: ['daniel', 'itai'],
    comments: [
      ['daniel', 'אני אהיה שם'],
      ['itai', 'גם אני, נתראה'],
    ],
  },
  {
    by: 'maya',
    hoursAgo: 1,
    body: 'השקיעה של היום. לפעמים צריך רק לעצור ולהסתכל 🧡',
    images: ['dunes.jpg'],
    likes: ['noa'],
    comments: [],
  },
]

const randomPart = () => randomBytes(9).toString('base64url')
const demoWhere = { email: { startsWith: EMAIL_PREFIX, endsWith: EMAIL_DOMAIN } }

/** Width and height from a JPEG header. */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]!
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
    }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

async function seed(dir: string): Promise<void> {
  if (!storageEnabled) throw new Error('Storage is not configured.')
  if (await prisma.user.count({ where: demoWhere })) throw new Error('Demo members exist already. Run "remove" first.')
  const lobby = await prisma.room.findFirst({ where: { trackId: null }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true } })
  if (!lobby) throw new Error('No community room.')

  const now = Date.now()
  const at = (hoursAgo: number, plusMin = 0) => new Date(now - hoursAgo * 3600_000 + plusMin * 60_000)
  const ids = {} as Record<Key, string>

  for (const m of MEMBERS) {
    const user = await prisma.user.create({
      data: {
        email: `${EMAIL_PREFIX}${m.key}${EMAIL_DOMAIN}`,
        fullName: m.name + DEMO_MARK,
        passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
        notifyEventReminders: false,
        notifyComeback: false,
        marketingOptIn: false,
        createdAt: at(24 * 9),
        subscriptions: {
          create: { status: 'ACTIVE', provider: 'demo', priceAgorot: 0, currentPeriodStart: new Date(now), currentPeriodEnd: new Date(now + 60 * 24 * 3600_000) },
        },
      },
      select: { id: true },
    })
    ids[m.key] = user.id
    if (m.avatar) {
      const key = `avatars/${user.id}/${randomPart()}.jpg`
      await putObject(key, await readFile(path.join(dir, m.avatar)), 'image/jpeg')
      await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: `${AVATAR_PATH}${key.slice('avatars/'.length)}` } })
    }
    console.log(`member: ${m.name}`)
  }

  for (const p of POSTS) {
    const authorId = ids[p.by]
    const createdAt = at(p.hoursAgo)
    const post = await prisma.post.create({ data: { roomId: lobby.id, authorId, kind: 'POST', body: p.body, createdAt }, select: { id: true } })

    for (const [order, file] of (p.images ?? []).entries()) {
      const bytes = await readFile(path.join(dir, file))
      const key = `posts/${authorId}/${randomPart()}.jpg`
      await putObject(key, bytes, 'image/jpeg')
      await prisma.postMedia.create({ data: { ownerId: authorId, postId: post.id, kind: 'IMAGE', storageKey: key, status: 'READY', order, createdAt, ...jpegSize(bytes) } })
    }
    if (p.video) {
      if (!bunnyEnabled) {
        console.warn('Bunny is not configured: the video post has no video.')
      } else {
        const video = await createVideo(`post [${authorId}] demo`)
        // The row comes first, so the Bunny webhook finds it when the encoding ends.
        await prisma.postMedia.create({ data: { ownerId: authorId, postId: post.id, kind: 'VIDEO', videoGuid: video.guid, status: 'PROCESSING', createdAt } })
        await uploadVideo(video.guid, await readFile(path.join(dir, p.video)))
      }
    }
    for (const [i, liker] of p.likes.entries()) {
      await prisma.postLike.create({ data: { postId: post.id, userId: ids[liker], createdAt: at(p.hoursAgo, 7 + i * 11) } })
    }
    for (const [i, [by, body]] of p.comments.entries()) {
      await prisma.comment.create({ data: { postId: post.id, authorId: ids[by], body, createdAt: at(p.hoursAgo, 12 + i * 23) } })
    }
    console.log(`post: ${p.body.split('\n')[0]!.slice(0, 40)}`)
  }
  console.log(`done: ${MEMBERS.length} members, ${POSTS.length} posts`)
}

async function remove(): Promise<void> {
  const users = await prisma.user.findMany({ where: demoWhere, select: { id: true, avatarUrl: true } })
  if (!users.length) return console.log('No demo members.')
  const userIds = users.map((u) => u.id)
  const media = await prisma.postMedia.findMany({ where: { ownerId: { in: userIds } }, select: { storageKey: true, videoGuid: true } })
  await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  await deleteMediaFiles(media)
  for (const u of users) {
    const key = u.avatarUrl ? avatarKeyOf(u.avatarUrl) : null
    if (key) await deleteObject(key).catch((err: unknown) => console.warn(`Could not delete ${key}`, err))
  }
  console.log(`removed: ${users.length} members, ${media.length} files`)
}

const [mode, dir] = process.argv.slice(2)
try {
  if (mode === 'seed' && dir) await seed(dir)
  else if (mode === 'remove') await remove()
  else console.log('Usage: node dist/demo-social.js seed <folder> | remove')
} finally {
  await prisma.$disconnect()
}
