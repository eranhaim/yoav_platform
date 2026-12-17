import { hashPassword } from './auth/password.ts'
import { prisma } from './db.ts'
import { env } from './env.ts'

// Safe to run many times: it only creates what is missing.
// Demo content is clearly marked "[דמו]" and stays in DRAFT on production until a person publishes it.
// No instructor names, syllabi or times are invented: placeholders say what is still missing.

const LAUNCH_AT = new Date('2026-12-28T18:00:00Z') // 20:00 Israel time
/** Categories whose rooms carry the no-signals rule in their description. */
const FINANCE_CATEGORIES = new Set(['crypto', 'trading', 'investing', 'real-estate'])

const TRACKS = [
  {
    slug: 'crypto',
    title: 'קריפטו',
    subtitle: 'להבין את השוק לפני שנכנסים אליו',
    description: 'מסלול הקריפטו. הסילבוס המלא יפורסם על ידי צוות התוכן.',
  },
  {
    slug: 'trading',
    title: 'מסחר',
    subtitle: 'ניתוח, משמעת וניהול סיכונים',
    description: 'מסלול המסחר. הסילבוס המלא יפורסם על ידי צוות התוכן.',
  },
  {
    slug: 'investing',
    title: 'השקעות',
    subtitle: 'לבנות תיק לטווח ארוך',
    description: 'מסלול ההשקעות. הסילבוס המלא יפורסם על ידי צוות התוכן.',
  },
]

async function main(): Promise<void> {
  await prisma.launchSettings.upsert({ where: { id: 1 }, create: { id: 1, launchAt: LAUNCH_AT, state: 'TEASER' }, update: {} })

  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const email = env.ADMIN_EMAIL.trim().toLowerCase()
    const existing = await prisma.user.findUnique({ where: { email } })
    if (!existing) {
      await prisma.user.create({
        data: {
          email,
          fullName: 'מנהל המערכת',
          passwordHash: await hashPassword(env.ADMIN_PASSWORD),
          roles: { create: [{ role: 'ADMIN' }] },
        },
      })
      console.log('seed: admin user created')
    }
  }

  const demo = !process.argv.includes('--no-demo')
  const demoStatus = env.NODE_ENV === 'production' ? 'DRAFT' : 'PUBLISHED'

  for (const [i, t] of TRACKS.entries()) {
    const track = await prisma.track.upsert({
      where: { slug: t.slug },
      create: { ...t, order: i, status: demo ? demoStatus : 'DRAFT' },
      update: {},
    })
    if (demo && (await prisma.module.count({ where: { trackId: track.id } })) === 0) {
      await prisma.module.create({
        data: {
          trackId: track.id,
          title: '[דמו] פרק פתיחה',
          description: 'פרק לדוגמה, להחלפה בתוכן האמיתי.',
          status: demoStatus,
          lessons: {
            create: [
              { title: '[דמו] שיעור ראשון', description: 'שיעור לדוגמה. הווידאו יועלה מאזור הניהול.', order: 0, status: demoStatus },
              { title: '[דמו] שיעור שני', description: 'שיעור לדוגמה. הווידאו יועלה מאזור הניהול.', order: 1, status: demoStatus },
            ],
          },
        },
      })
    }
  }

  await prisma.room.upsert({
    where: { slug: 'general' },
    create: { slug: 'general', title: 'הלובי', description: 'החדר הכללי של המועדון: היכרות, שאלות ושיתופים.', order: 0 },
    update: {},
  })
  await seedRoomDrawers()

  if ((await prisma.instructorProfile.count()) === 0) {
    await prisma.instructorProfile.create({
      data: {
        displayName: 'יואב',
        headline: 'מייסד המועדון',
        bio: null,
        published: false,
        tracks: { connect: (await prisma.track.findMany({ select: { id: true } })).map((t) => ({ id: t.id })) },
      },
    })
  }

  console.log('seed: done')
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())

/** Chat rooms sit in drawers, one drawer per course category. Rooms of single tracks are gone:
 *  empty ones are removed, and each category gets a first room once (then the admin opens more). */
async function seedRoomDrawers(): Promise<void> {
  const gone = await prisma.room.deleteMany({ where: { trackId: { not: null }, messages: { none: {} }, posts: { none: {} } } })
  if (gone.count) console.log(`seed: removed ${gone.count} empty track rooms`)
  if (await prisma.room.count({ where: { categoryId: { not: null } } })) return
  const categories = await prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true, slug: true, title: true } })
  for (const c of categories) {
    await prisma.room.upsert({
      where: { slug: `${c.slug}-room` },
      create: {
        slug: `${c.slug}-room`,
        title: `חדר ${c.title}`,
        categoryId: c.id,
        description: FINANCE_CATEGORIES.has(c.slug)
          ? 'חדר לניתוחים ולמידה בלבד. אין כאן איתותים, המלצות קנייה או מכירה, או ניהול כספים.'
          : `שאלות ודיונים על ${c.title}.`,
      },
      update: {},
    })
  }
  if (categories.length) console.log(`seed: opened ${categories.length} room drawers`)
}

