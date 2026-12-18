import { prisma } from '../db.ts'

// A demo catalog for presentations: categories, instructors and courses that look like the real thing.
// Every row it makes has demo = true. The names are invented and the portraits are stock photos, so
// remove all of it when the real catalog is in:
//
//   node dist/scripts/demo.js            create (or refresh) the demo catalog
//   node dist/scripts/demo.js --remove   delete every demo row

// Stock portraits from Unsplash (free licence, no famous people).
const photo = (id: string) => `https://images.unsplash.com/photo-${id}`

const CATEGORIES = [
  { slug: 'crypto', title: 'קריפטו', icon: 'coin' },
  { slug: 'trading', title: 'מסחר', icon: 'trendUp' },
  { slug: 'investing', title: 'השקעות', icon: 'layers' },
  { slug: 'real-estate', title: 'נדל"ן', icon: 'home' },
  { slug: 'business', title: 'יזמות ועסקים', icon: 'briefcase' },
  { slug: 'marketing', title: 'שיווק ומכירות', icon: 'target' },
  { slug: 'ai', title: 'AI וטכנולוגיה', icon: 'sparkles' },
  { slug: 'mindset', title: 'מיינדסט', icon: 'compass' },
  { slug: 'money', title: 'כסף אישי', icon: 'wallet' },
  { slug: 'career', title: 'קריירה', icon: 'route' },
]

// The club opens with 10 courses, so the demo has 10: one in each category.
// A category that already has a real published course gets no demo course (the real one takes its place).
// [category, slug, title, subtitle, instructor, photo id, lessons, age in days]
const COURSES: [string, string, string, string, string, string, number, number][] = [
  ['crypto', 'bitcoin-basics', 'ביטקוין מהיסוד', 'איך הרשת עובדת, ומה באמת מחזיקים', 'דניאל אשכנזי', '1533101585792-27f81a845550', 8, 3],
  ['trading', 'technical-analysis', 'ניתוח טכני: הבסיס', 'גרפים, מגמות ורמות', 'איתי מזרחי', '1614010966237-74489a16848b', 9, 5],
  ['investing', 'long-term-portfolio', 'בניית תיק לטווח ארוך', 'פיזור, הקצאה ואיזון', 'מיכל שטרן', '1774804819277-09f24510f23e', 8, 10],
  ['real-estate', 'first-deal', 'נדל"ן: העסקה הראשונה', 'מחיפוש ועד חתימה', 'עידן פרץ', '1715515012774-501892dcabe4', 7, 18],
  ['business', 'idea-to-business', 'מרעיון לעסק', 'בדיקת שוק לפני שמשקיעים', 'יעל ברק', '1792678624272-ff70bd82d8c8', 8, 14],
  ['marketing', 'personal-brand', 'מותג אישי ברשת', 'תוכן, קול ועקביות', 'רותם סלע', '1714462396037-1cf060ec3be9', 7, 4],
  ['ai', 'ai-daily-work', 'AI לעבודה היומיומית', 'כלים שחוסכים שעות', 'אריאל וקנין', '1661500291225-0fcdd4344c45', 6, 1],
  ['mindset', 'habits', 'הרגלים של התמדה', 'לבנות שגרה שמחזיקה', 'עדי מור', '1777146464379-c527ae8c92f0', 5, 7],
  ['money', 'personal-budget', 'תקציב אישי שעובד', 'לדעת לאן הכסף הולך', 'אופיר דהן', '1587397845856-e6cf49176c70', 4, 11],
  ['career', 'salary-negotiation', 'משא ומתן על שכר', 'הכנה, מספרים ושיחה', 'אלעד צור', '1558730234-d8b2281b0d00', 3, 15],
]

const LESSONS = ['פתיחה: מה נלמד', 'עקרונות היסוד', 'הטעויות הנפוצות', 'כלים ושיטות עבודה', 'מקרה מבחן', 'תרגול מעשי', 'בניית תוכנית אישית', 'שאלות ותשובות', 'סיכום וצעדים הבאים']

async function remove(): Promise<void> {
  const tracks = await prisma.track.deleteMany({ where: { demo: true } })
  const people = await prisma.instructorProfile.deleteMany({ where: { demo: true } })
  const categories = await prisma.category.deleteMany({ where: { demo: true } })
  console.log(`demo: removed ${tracks.count} courses, ${people.count} instructors, ${categories.count} categories`)
}

async function create(): Promise<void> {
  const categoryId = new Map<string, string>()
  for (const [i, c] of CATEGORIES.entries()) {
    const row = await prisma.category.upsert({ where: { slug: c.slug }, create: { ...c, order: i, demo: true }, update: { title: c.title, icon: c.icon, order: i } })
    categoryId.set(c.slug, row.id)
  }
  const titles = new Map(CATEGORIES.map((c) => [c.slug, c.title]))

  // The categories that have a real course, and the demo courses to keep.
  const real = await prisma.track.findMany({ where: { demo: false, status: 'PUBLISHED', categoryId: { not: null } }, select: { categoryId: true } })
  const taken = new Set(real.map((t) => t.categoryId))
  const wanted = COURSES.filter(([category]) => !taken.has(categoryId.get(category) ?? null))
  const keep = wanted.map(([, slug]) => slug)

  // Remove the demo courses that are not in the list (a smaller catalog, or a real course took the place),
  // and then the demo instructors left with no course.
  const gone = await prisma.track.deleteMany({ where: { demo: true, slug: { notIn: keep } } })
  const people = await prisma.instructorProfile.deleteMany({ where: { demo: true, tracks: { none: {} }, reels: { none: {} }, events: { none: {} } } })
  if (gone.count || people.count) console.log(`demo: removed ${gone.count} courses and ${people.count} instructors that are not in the list`)

  let made = 0
  for (const [i, [category, slug, title, subtitle, name, photoId, lessons, ageDays]] of wanted.entries()) {
    const existing = await prisma.track.findUnique({ where: { slug }, select: { id: true, demo: true } })
    if (existing) {
      // A demo course that is already there gets the current pictures.
      if (existing.demo) {
        await prisma.track.update({ where: { id: existing.id }, data: { coverUrl: photo(photoId) } })
        await prisma.instructorProfile.updateMany({ where: { demo: true, displayName: name }, data: { photoUrl: photo(photoId) } })
      }
      continue
    }
    const person =
      (await prisma.instructorProfile.findFirst({ where: { demo: true, displayName: name }, select: { id: true } })) ??
      (await prisma.instructorProfile.create({
        data: {
          displayName: name,
          headline: titles.get(category),
          bio: 'פרופיל לדוגמה. הפרטים יוחלפו בפרטי המדריך.',
          photoUrl: photo(photoId),
          published: true,
          demo: true,
        },
        select: { id: true },
      }))
    const createdAt = new Date(Date.now() - ageDays * 86_400_000)
    await prisma.track.create({
      data: {
        slug,
        title,
        subtitle,
        description: `${subtitle}. קורס לדוגמה: התוכן והסילבוס יוחלפו.`,
        status: 'PUBLISHED',
        order: 100 + i,
        demo: true,
        coverUrl: photo(photoId),
        categoryId: categoryId.get(category),
        createdAt,
        instructors: { connect: { id: person.id } },
        modules: {
          create: {
            title: 'שיעורי הקורס',
            status: 'PUBLISHED',
            lessons: {
              create: LESSONS.slice(0, lessons).map((lessonTitle, n) => ({
                title: lessonTitle,
                description: 'שיעור לדוגמה. הווידאו יועלה מאזור הניהול.',
                order: n,
                status: 'PUBLISHED' as const,
                instructorId: person.id,
                durationSec: (6 + ((i * 7 + n * 5) % 19)) * 60,
                createdAt,
              })),
            },
          },
        },
      },
    })
    made++
  }
  console.log(`demo: ${made} courses created, ${wanted.length - made} were there already`)
}

await (process.argv.includes('--remove') ? remove() : create())
await prisma.$disconnect()
