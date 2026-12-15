import { prisma } from '../db.ts'

// A demo catalog for presentations: categories, instructors and courses that look like the real thing.
// Every row it makes has demo = true. The names are invented and the portraits are stock photos, so
// all of it must go before the launch:
//
//   node dist/scripts/demo.js            create (or refresh) the demo catalog
//   node dist/scripts/demo.js --remove   delete every demo row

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

// [category, slug, title, subtitle, instructor, photo id, lessons, age in days]
const COURSES: [string, string, string, string, string, string, number, number][] = [
  ['crypto', 'bitcoin-basics', 'ביטקוין מהיסוד', 'איך הרשת עובדת, ומה באמת מחזיקים', 'דניאל אשכנזי', '1507003211169-0a1dd7228f2d', 8, 3],
  ['crypto', 'wallets-security', 'ארנקים ואבטחה', 'לשמור על הנכסים הדיגיטליים בעצמכם', 'מאיה רוזן', '1494790108377-be9c29b29330', 5, 40],
  ['crypto', 'ethereum-contracts', 'אתריום וחוזים חכמים', 'מה אפשר לבנות על בלוקצ׳יין', 'עומר בן דוד', '1500648767791-00dcc994a43e', 7, 12],
  ['crypto', 'defi-clear', 'DeFi בלי בלבול', 'פרוטוקולים, נזילות וסיכונים', 'נועה פרידמן', '1544005313-94ddf0286df2', 6, 75],
  ['crypto', 'onchain-data', 'קריאת נתוני רשת', 'און־צ׳יין: מה הנתונים מספרים', 'יונתן שגיא', '1506794778202-cad84cf45f1d', 4, 8],
  ['trading', 'technical-analysis', 'ניתוח טכני: הבסיס', 'גרפים, מגמות ורמות', 'איתי מזרחי', '1519085360753-af0119f7cbe7', 9, 5],
  ['trading', 'risk-management', 'ניהול סיכונים במסחר', 'גודל פוזיציה, סטופ ומשמעת', 'שירה לוין', '1573496359142-b8d87734a5a2', 6, 30],
  ['trading', 'trader-psychology', 'פסיכולוגיה של סוחר', 'להחליט טוב תחת לחץ', 'אלון קרמר', '1560250097-0b93528c311a', 5, 16],
  ['trading', 'day-trading-routine', 'מסחר יומי: שגרת עבודה', 'הכנה, ביצוע ותחקיר', 'תמר גולן', '1573497019940-1c28c88b4f3e', 7, 90],
  ['trading', 'trading-journal', 'יומן מסחר', 'למדוד, ללמוד ולהשתפר', 'רון אביטל', '1556157382-97eda2d62296', 3, 55],
  ['investing', 'long-term-portfolio', 'בניית תיק לטווח ארוך', 'פיזור, הקצאה ואיזון', 'מיכל שטרן', '1438761681033-6461ffad8d80', 8, 10],
  ['investing', 'etf-start', 'קרנות סל למתחילים', 'מדדים, דמי ניהול ומה שביניהם', 'גיא נחום', '1531427186611-ecfd6d936c79', 5, 48],
  ['investing', 'financial-reports', 'קריאת דוחות כספיים', 'להבין חברה דרך המספרים', 'אבי רוזנטל', '1472099645785-5658abf4ff4e', 9, 110],
  ['investing', 'compounding', 'ריבית דריבית בפועל', 'זמן, התמדה והרגלים', 'ליאור דיין', '1580489944761-15a19d654956', 3, 2],
  ['real-estate', 'first-deal', 'נדל"ן: העסקה הראשונה', 'מחיפוש ועד חתימה', 'עידן פרץ', '1547425260-76bcadfb4f2c', 7, 18],
  ['real-estate', 'mortgages', 'מימון ומשכנתאות', 'מסלולים, ריביות והחזר', 'הדס קליין', '1508214751196-bcfd4ca60f91', 6, 62],
  ['real-estate', 'abroad', 'נדל"ן בחו"ל', 'שווקים, מיסוי וניהול מרחוק', 'משה אלמוג', '1557862921-37829c790f19', 5, 6],
  ['business', 'idea-to-business', 'מרעיון לעסק', 'בדיקת שוק לפני שמשקיעים', 'יעל ברק', '1499952127939-9bbf5af6c51c', 8, 14],
  ['business', 'pricing', 'תמחור שמחזיק עסק', 'עלויות, ערך ומרווח', 'נדב שלום', '1492562080023-ab3db95bfbce', 4, 33],
  ['business', 'cash-flow', 'ניהול תזרים מזומנים', 'לראות את החודשים הבאים', 'אורית חזן', '1567532939604-b6b5b0db2604', 5, 80],
  ['business', 'first-team', 'בניית צוות ראשון', 'גיוס, הגדרת תפקיד וניהול', 'אסף טל', '1566492031773-4f4e44671857', 6, 9],
  ['marketing', 'personal-brand', 'מותג אישי ברשת', 'תוכן, קול ועקביות', 'רותם סלע', '1524504388940-b1c1722653e1', 7, 4],
  ['marketing', 'sales-no-pressure', 'מכירות בלי לחץ', 'שיחה, הקשבה וסגירה', 'תומר חדד', '1564564321837-a57b7070ac4f', 5, 45],
  ['marketing', 'content-marketing', 'שיווק בתוכן', 'מקהל למתעניינים', 'דנה אורן', '1544717305-2782549b5136', 6, 70],
  ['ai', 'ai-daily-work', 'AI לעבודה היומיומית', 'כלים שחוסכים שעות', 'אריאל וקנין', '1568602471122-7832951cc4c5', 6, 1],
  ['ai', 'small-business-automation', 'אוטומציה לעסק קטן', 'תהליכים שרצים לבד', 'קרן אדלר', '1594744803329-e58b31de8bf5', 4, 20],
  ['ai', 'ai-data-analysis', 'בינה מלאכותית לניתוח נתונים', 'משאלה לתובנה', 'בועז נגר', '1562788869-4ed32648eb72', 8, 52],
  ['mindset', 'habits', 'הרגלים של התמדה', 'לבנות שגרה שמחזיקה', 'עדי מור', '1607746882042-944635dfe10e', 5, 7],
  ['mindset', 'decisions', 'קבלת החלטות', 'לחשוב בבהירות כשיש אי ודאות', 'שחר ביטון', '1545167622-3a6ac756afa4', 6, 36],
  ['mindset', 'time-energy', 'ניהול זמן ואנרגיה', 'פחות עומס, יותר מיקוד', 'ענבל רגב', '1619895862022-09114b41f16f', 3, 95],
  ['money', 'personal-budget', 'תקציב אישי שעובד', 'לדעת לאן הכסף הולך', 'אופיר דהן', '1513956589380-bad6acb9b9d4', 4, 11],
  ['money', 'pension-savings', 'פנסיה וחיסכון', 'להבין את מה שכבר יש לכם', 'סיגל פולק', '1534528741775-53994a69daeb', 7, 60],
  ['career', 'salary-negotiation', 'משא ומתן על שכר', 'הכנה, מספרים ושיחה', 'אלעד צור', '1548372290-8d01b6c8e78c', 3, 15],
  ['career', 'career-change', 'מעבר קריירה', 'לתכנן את הצעד הבא', 'הילה נוי', '1531123897727-8f129e1688ce', 5, 28],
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

  let made = 0
  for (const [i, [category, slug, title, subtitle, name, photoId, lessons, ageDays]] of COURSES.entries()) {
    if (await prisma.track.findUnique({ where: { slug }, select: { id: true } })) continue
    const person =
      (await prisma.instructorProfile.findFirst({ where: { demo: true, displayName: name }, select: { id: true } })) ??
      (await prisma.instructorProfile.create({
        data: {
          displayName: name,
          headline: titles.get(category),
          bio: 'פרופיל לדוגמה. הפרטים יוחלפו בפרטי המדריך לפני ההשקה.',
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
        description: `${subtitle}. קורס לדוגמה: התוכן והסילבוס יוחלפו לפני ההשקה.`,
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
  console.log(`demo: ${made} courses created, ${COURSES.length - made} were there already`)
}

await (process.argv.includes('--remove') ? remove() : create())
await prisma.$disconnect()
