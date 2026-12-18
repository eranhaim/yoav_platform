import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { hashPassword } from './auth/password.ts'
import { prisma } from './db.ts'
import { AVATAR_PATH, avatarKeyOf, BANNER_PATH, bannerKeyOf, POST_MEDIA_PATH, postMediaUrl } from './routes/media.ts'
import { deleteMediaFiles } from './social/media.ts'
import { deleteObject, getObjectBytes, putObject, storageEnabled } from './storage.ts'
import { bunnyEnabled, createVideo, uploadVideo } from './video/bunny.ts'

// Demo members for the community, so the team sees the feed, the profiles, likes and comments
// with content before real members post. Run in the api container:
//   node dist/demo-social.js seed <folder with the demo images>
//   node dist/demo-social.js remove
//   node dist/demo-social.js products <folder>   (adds only the market products, to demo members seeded before the market)
//   node dist/demo-social.js product-categories  (gives the demo products made before market categories their category)
//   node dist/demo-social.js tenure              (members seeded before the avatar frames: old join dates and cover pictures)
// Demo members have "(דמו)" in their name, an address at demo.invalid, a password nobody knows,
// no e-mails, and a free subscription (provider "demo", price 0) that opens the community.
// "remove" deletes them with all they posted and offered in the market, their files and their videos.

const EMAIL_PREFIX = 'demo-social-'
const EMAIL_DOMAIN = '@demo.invalid'
const DEMO_MARK = ' (דמו)'

type Key = 'noa' | 'itai' | 'maya' | 'daniel' | 'shira' | 'omer'

// monthsAgo: how long ago they "joined", so the avatar frames show every level (frames.ts):
// 38 legend, 15 diamond, 8 gold, 4 silver, 2 bronze, 0 none. banner: a cover picture from the demo images.
const MEMBERS: { key: Key; name: string; avatar: string | null; bio: string; monthsAgo: number; banner?: string }[] = [
  { key: 'noa', name: 'נועה לוי', avatar: 'avatar1.jpg', bio: 'אוהבת ספרים, ריצות בוקר וקפה חזק. לומדת להשקיע ולחסוך בלי לוותר על החיים.', monthsAgo: 38, banner: 'peaks.jpg' },
  { key: 'itai', name: 'איתי כהן', avatar: 'avatar2.jpg', bio: 'מפתח תוכנה ביום, לומד שיווק בלילה. מחפש שותפים ללמידה קבועה.', monthsAgo: 15, banner: 'aurora.jpg' },
  { key: 'maya', name: 'מאיה פרץ', avatar: 'avatar3.jpg', bio: 'צלמת חובבת ומטיילת בצפון. פה כדי ללמוד לעבוד פחות ולחיות יותר 🌿', monthsAgo: 8, banner: 'lake.jpg' },
  { key: 'daniel', name: 'דניאל אברהם', avatar: 'avatar4.jpg', bio: 'בונה עסק קטן מהבית. משתף מה עובד ומה לא, בלי פילטרים.', monthsAgo: 4 },
  { key: 'shira', name: 'שירה מזרחי', avatar: null, bio: 'אמא לשניים ומורה ליוגה. מאמינה שאפשר להתחיל מחדש בכל גיל.', monthsAgo: 2 }, // no photo: shows the initials
  { key: 'omer', name: 'עומר ביטון', avatar: 'avatar5.jpg', bio: 'הרגלים קטנים, תוצאות גדולות. קם מוקדם, קורא הרבה, רושם כל הוצאה.', monthsAgo: 0 },
]

/** The join date of a demo member: monthsAgo months before nine days ago. */
function joinedAt(now: number, monthsAgo: number): Date {
  const d = new Date(now - 9 * 24 * 3600_000)
  d.setUTCMonth(d.getUTCMonth() - monthsAgo)
  return d
}

async function putBanner(userId: string, bytes: Buffer): Promise<void> {
  const key = `banners/${userId}/${randomPart()}.jpg`
  await putObject(key, bytes, 'image/jpeg')
  await prisma.user.update({ where: { id: userId }, data: { bannerUrl: `${BANNER_PATH}${key.slice('banners/'.length)}` } })
}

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

type DemoProduct = { by: Key; daysAgo: number; title: string; description: string; priceIls: number; image: string; link?: string; category?: string }

// Market products (no payment in the club: a product may link to the seller). The demo links go to example.com.
const PRODUCTS: DemoProduct[] = [
  { by: 'maya', daysAgo: 6, title: 'הדפס קנבס: שקיעה בדיונות', description: 'הדפס קנבס איכותי של צילום מקורי מהמדבר. 40x60 ס"מ, מוכן לתלייה.', priceIls: 290, image: 'dunes.jpg', link: 'https://example.com' },
  { by: 'maya', daysAgo: 3, title: 'סדנת צילום טבע ליום אחד', description: 'יוצאים לצפון עם המצלמה (או הטלפון). קומפוזיציה, אור ועריכה בסיסית. קבוצה קטנה, עד 8 משתתפים.', priceIls: 450, image: 'mountains.jpg' },
  { by: 'daniel', daysAgo: 5, title: 'נרות ריחניים בעבודת יד', description: 'סט של 3 נרות משעוות סויה, בריחות וניל, לבנדר ועצי הדר. מכינים בבית, בכמויות קטנות.', priceIls: 89, image: 'bokeh.jpg', link: 'https://example.com' },
  { by: 'daniel', daysAgo: 2, title: 'שיחת ייעוץ: עסק קטן מהבית', description: 'שעה בזום על הצעדים הראשונים: רעיון, תמחור, ספקים ולקוחות ראשונים. מהניסיון שלי, בלי סיסמאות.', priceIls: 350, image: 'city.jpg', category: 'business' },
  { by: 'shira', daysAgo: 4, title: 'שיעור יוגה פרטי בטבע', description: 'שיעור אישי של שעה ליד המים, מותאם לכל רמה. מזרן עליי.', priceIls: 180, image: 'lake.jpg', category: 'mindset' },
  { by: 'omer', daysAgo: 1, title: 'מחברת הרגלים ל-90 יום', description: 'מחברת מודפסת למעקב יומי אחרי הרגלים והוצאות. עמוד אחד ביום, חמש דקות כתיבה.', priceIls: 79, image: 'sunrise.jpg', category: 'money' },
]

/** Adds the market products of the demo members. Their pictures go to the bucket like post pictures. */
async function seedProducts(dir: string, ids: Partial<Record<Key, string>>): Promise<number> {
  let count = 0
  for (const p of PRODUCTS) {
    const ownerId = ids[p.by]
    if (!ownerId) continue
    const key = `posts/${ownerId}/${randomPart()}.jpg`
    await putObject(key, await readFile(path.join(dir, p.image)), 'image/jpeg')
    const createdAt = new Date(Date.now() - p.daysAgo * 24 * 3600_000)
    const category = p.category ? await prisma.category.findUnique({ where: { slug: p.category }, select: { id: true } }) : null
    await prisma.product.create({
      data: { ownerId, title: p.title + DEMO_MARK, description: p.description, priceIls: p.priceIls, imageUrl: postMediaUrl(key), link: p.link ?? null, categoryId: category?.id ?? null, createdAt },
    })
    console.log(`product: ${p.title}`)
    count += 1
  }
  return count
}

/** The products mode: demo members that exist already get the products (once). */
async function addProducts(dir: string): Promise<void> {
  if (!storageEnabled) throw new Error('Storage is not configured.')
  const users = await prisma.user.findMany({ where: demoWhere, select: { id: true, email: true } })
  if (!users.length) throw new Error('No demo members. Run "seed" first.')
  if (await prisma.product.count({ where: { ownerId: { in: users.map((u) => u.id) } } })) throw new Error('Demo products exist already.')
  const ids: Partial<Record<Key, string>> = {}
  for (const m of MEMBERS) {
    const u = users.find((x) => x.email === `${EMAIL_PREFIX}${m.key}${EMAIL_DOMAIN}`)
    if (!u) continue
    ids[m.key] = u.id
    // Demo members seeded before bios existed get theirs here.
    await prisma.user.update({ where: { id: u.id }, data: { bio: m.bio } })
  }
  console.log(`done: ${await seedProducts(dir, ids)} products`)
}

/** The product-categories mode: demo products without a category get the one in the list above (by title). */
async function addProductCategories(): Promise<void> {
  const users = await prisma.user.findMany({ where: demoWhere, select: { id: true } })
  let count = 0
  for (const p of PRODUCTS) {
    if (!p.category) continue
    const category = await prisma.category.findUnique({ where: { slug: p.category }, select: { id: true } })
    if (!category) continue
    const out = await prisma.product.updateMany({
      where: { ownerId: { in: users.map((u) => u.id) }, title: p.title + DEMO_MARK, categoryId: null },
      data: { categoryId: category.id },
    })
    count += out.count
  }
  console.log(`done: ${count} demo products got a category`)
}

async function seed(dir: string): Promise<void> {
  if (!storageEnabled) throw new Error('Storage is not configured.')
  if (await prisma.user.count({ where: demoWhere })) throw new Error('Demo members exist already. Run "remove" first.')
  const lobby = await prisma.room.findFirst({ where: { trackId: null, categoryId: null }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true } })
  if (!lobby) throw new Error('No community room.')

  const now = Date.now()
  const at = (hoursAgo: number, plusMin = 0) => new Date(now - hoursAgo * 3600_000 + plusMin * 60_000)
  const ids = {} as Record<Key, string>

  for (const m of MEMBERS) {
    const user = await prisma.user.create({
      data: {
        email: `${EMAIL_PREFIX}${m.key}${EMAIL_DOMAIN}`,
        fullName: m.name + DEMO_MARK,
        bio: m.bio,
        passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
        notifyEventReminders: false,
        notifyComeback: false,
        marketingOptIn: false,
        createdAt: joinedAt(now, m.monthsAgo),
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
    if (m.banner) await putBanner(user.id, await readFile(path.join(dir, m.banner)))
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
  const products = await seedProducts(dir, ids)
  console.log(`done: ${MEMBERS.length} members, ${POSTS.length} posts, ${products} products`)
}

/** Old join dates and cover pictures for demo members seeded before the avatar frames. */
async function tenure(): Promise<void> {
  const now = Date.now()
  const users = await prisma.user.findMany({ where: demoWhere, select: { id: true, email: true, bannerUrl: true } })
  if (!users.length) return console.log('No demo members.')
  const byEmail = new Map(users.map((u) => [u.email, u]))
  // The cover pictures come from the landscapes of the demo posts, which are already in the bucket.
  const pictures = await prisma.postMedia.findMany({
    where: { ownerId: { in: users.map((u) => u.id) }, kind: 'IMAGE', storageKey: { not: null } },
    orderBy: { createdAt: 'asc' },
    select: { storageKey: true },
  })
  let next = 0
  for (const m of MEMBERS) {
    const u = byEmail.get(`${EMAIL_PREFIX}${m.key}${EMAIL_DOMAIN}`)
    if (!u) continue
    await prisma.user.update({ where: { id: u.id }, data: { createdAt: joinedAt(now, m.monthsAgo) } })
    if (m.banner && !u.bannerUrl && storageEnabled) {
      const key = pictures[next++]?.storageKey
      const bytes = key ? await getObjectBytes(key) : null
      if (bytes) await putBanner(u.id, bytes)
    }
    console.log(`member: ${m.name}, joined ${m.monthsAgo} months ago`)
  }
  console.log('done')
}

async function remove(): Promise<void> {
  const users = await prisma.user.findMany({ where: demoWhere, select: { id: true, avatarUrl: true, bannerUrl: true } })
  if (!users.length) return console.log('No demo members.')
  const userIds = users.map((u) => u.id)
  const media = await prisma.postMedia.findMany({ where: { ownerId: { in: userIds } }, select: { storageKey: true, videoGuid: true } })
  // Products go with their owner (cascade); their pictures and videos are removed here.
  const products = await prisma.product.findMany({ where: { ownerId: { in: userIds } }, select: { imageUrl: true, videoGuid: true } })
  for (const p of products) {
    media.push({ storageKey: p.imageUrl.startsWith(POST_MEDIA_PATH) ? `posts/${p.imageUrl.slice(POST_MEDIA_PATH.length)}` : null, videoGuid: p.videoGuid })
  }
  await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  await deleteMediaFiles(media)
  for (const u of users) {
    for (const key of [u.avatarUrl ? avatarKeyOf(u.avatarUrl) : null, u.bannerUrl ? bannerKeyOf(u.bannerUrl) : null]) {
      if (key) await deleteObject(key).catch((err: unknown) => console.warn(`Could not delete ${key}`, err))
    }
  }
  console.log(`removed: ${users.length} members, ${products.length} products, ${media.length} files`)
}

const [mode, dir] = process.argv.slice(2)
try {
  if (mode === 'seed' && dir) await seed(dir)
  else if (mode === 'remove') await remove()
  else if (mode === 'products' && dir) await addProducts(dir)
  else if (mode === 'product-categories') await addProductCategories()
  else if (mode === 'tenure') await tenure()
  else console.log('Usage: node dist/demo-social.js seed <folder> | remove | products <folder> | product-categories | tenure')
} finally {
  await prisma.$disconnect()
}
