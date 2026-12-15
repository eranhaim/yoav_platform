import { prisma } from '../db.ts'

// A demo catalog for presentations: categories, instructors and courses that look like the real thing.
// Every row it makes has demo = true. The names are invented and the portraits are stock photos, so
// all of it must go before the launch:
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

// [category, slug, title, subtitle, instructor, photo id, lessons, age in days]
const COURSES: [string, string, string, string, string, string, number, number][] = [
  ['crypto', 'bitcoin-basics', 'ביטקוין מהיסוד', 'איך הרשת עובדת, ומה באמת מחזיקים', 'דניאל אשכנזי', '1533101585792-27f81a845550', 8, 3],
  ['crypto', 'wallets-security', 'ארנקים ואבטחה', 'לשמור על הנכסים הדיגיטליים בעצמכם', 'מאיה רוזן', '1654765437547-6b572f52ee1a', 5, 40],
  ['crypto', 'ethereum-contracts', 'אתריום וחוזים חכמים', 'מה אפשר לבנות על בלוקצ׳יין', 'עומר בן דוד', '1507126117511-e87526de90e2', 7, 12],
  ['crypto', 'defi-clear', 'DeFi בלי בלבול', 'פרוטוקולים, נזילות וסיכונים', 'נועה פרידמן', '1532170579297-281918c8ae72', 6, 75],
  ['crypto', 'onchain-data', 'קריאת נתוני רשת', 'און־צ׳יין: מה הנתונים מספרים', 'יונתן שגיא', '1784841399279-7e25f456d41a', 4, 8],
  ['trading', 'technical-analysis', 'ניתוח טכני: הבסיס', 'גרפים, מגמות ורמות', 'איתי מזרחי', '1614010966237-74489a16848b', 9, 5],
  ['trading', 'risk-management', 'ניהול סיכונים במסחר', 'גודל פוזיציה, סטופ ומשמעת', 'שירה לוין', '1506863530036-1efeddceb993', 6, 30],
  ['trading', 'trader-psychology', 'פסיכולוגיה של סוחר', 'להחליט טוב תחת לחץ', 'אלון קרמר', '1707068869917-6e5493b27932', 5, 16],
  ['trading', 'day-trading-routine', 'מסחר יומי: שגרת עבודה', 'הכנה, ביצוע ותחקיר', 'תמר גולן', '1774689046306-f08a00221b6b', 7, 90],
  ['trading', 'trading-journal', 'יומן מסחר', 'למדוד, ללמוד ולהשתפר', 'רון אביטל', '1658797508731-cf8961a3b414', 3, 55],
  ['investing', 'long-term-portfolio', 'בניית תיק לטווח ארוך', 'פיזור, הקצאה ואיזון', 'מיכל שטרן', '1774804819277-09f24510f23e', 8, 10],
  ['investing', 'etf-start', 'קרנות סל למתחילים', 'מדדים, דמי ניהול ומה שביניהם', 'גיא נחום', '1658797505545-9c7b6be1ab9d', 5, 48],
  ['investing', 'financial-reports', 'קריאת דוחות כספיים', 'להבין חברה דרך המספרים', 'אבי רוזנטל', '1695619358712-3f19cf62e5df', 9, 110],
  ['investing', 'compounding', 'ריבית דריבית בפועל', 'זמן, התמדה והרגלים', 'ליאור דיין', '1776661165348-63e1d4ad7b9f', 3, 2],
  ['real-estate', 'first-deal', 'נדל"ן: העסקה הראשונה', 'מחיפוש ועד חתימה', 'עידן פרץ', '1715515012774-501892dcabe4', 7, 18],
  ['real-estate', 'mortgages', 'מימון ומשכנתאות', 'מסלולים, ריביות והחזר', 'הדס קליין', '1772544797306-42ffcda5c63b', 6, 62],
  ['real-estate', 'abroad', 'נדל"ן בחו"ל', 'שווקים, מיסוי וניהול מרחוק', 'משה אלמוג', '1668621819576-e5a92bcd7e15', 5, 6],
  ['business', 'idea-to-business', 'מרעיון לעסק', 'בדיקת שוק לפני שמשקיעים', 'יעל ברק', '1792678624272-ff70bd82d8c8', 8, 14],
  ['business', 'pricing', 'תמחור שמחזיק עסק', 'עלויות, ערך ומרווח', 'נדב שלום', '1711542392216-6463ff02e5d8', 4, 33],
  ['business', 'cash-flow', 'ניהול תזרים מזומנים', 'לראות את החודשים הבאים', 'אורית חזן', '1648333675371-8fe250de4d33', 5, 80],
  ['business', 'first-team', 'בניית צוות ראשון', 'גיוס, הגדרת תפקיד וניהול', 'אסף טל', '1608649672519-e8797a9560cf', 6, 9],
  ['marketing', 'personal-brand', 'מותג אישי ברשת', 'תוכן, קול ועקביות', 'רותם סלע', '1714462396037-1cf060ec3be9', 7, 4],
  ['marketing', 'sales-no-pressure', 'מכירות בלי לחץ', 'שיחה, הקשבה וסגירה', 'תומר חדד', '1648817976768-a2fdcba20f9a', 5, 45],
  ['marketing', 'content-marketing', 'שיווק בתוכן', 'מקהל למתעניינים', 'דנה אורן', '1644551012443-00cfd90f9640', 6, 70],
  ['ai', 'ai-daily-work', 'AI לעבודה היומיומית', 'כלים שחוסכים שעות', 'אריאל וקנין', '1661500291225-0fcdd4344c45', 6, 1],
  ['ai', 'small-business-automation', 'אוטומציה לעסק קטן', 'תהליכים שרצים לבד', 'קרן אדלר', '1653263170116-b5c9df71e5ee', 4, 20],
  ['ai', 'ai-data-analysis', 'בינה מלאכותית לניתוח נתונים', 'משאלה לתובנה', 'בועז נגר', '1728932976150-7e81ef17e734', 8, 52],
  ['mindset', 'habits', 'הרגלים של התמדה', 'לבנות שגרה שמחזיקה', 'עדי מור', '1777146464379-c527ae8c92f0', 5, 7],
  ['mindset', 'decisions', 'קבלת החלטות', 'לחשוב בבהירות כשיש אי ודאות', 'שחר ביטון', '1596604820148-da737958af16', 6, 36],
  ['mindset', 'time-energy', 'ניהול זמן ואנרגיה', 'פחות עומס, יותר מיקוד', 'ענבל רגב', '1536766768598-e09213fdcf22', 3, 95],
  ['money', 'personal-budget', 'תקציב אישי שעובד', 'לדעת לאן הכסף הולך', 'אופיר דהן', '1587397845856-e6cf49176c70', 4, 11],
  ['money', 'pension-savings', 'פנסיה וחיסכון', 'להבין את מה שכבר יש לכם', 'סיגל פולק', '1496203695688-3b8985780d6a', 7, 60],
  ['career', 'salary-negotiation', 'משא ומתן על שכר', 'הכנה, מספרים ושיחה', 'אלעד צור', '1558730234-d8b2281b0d00', 3, 15],
  ['career', 'career-change', 'מעבר קריירה', 'לתכנן את הצעד הבא', 'הילה נוי', '1777430926837-f226c651f9cf', 5, 28],
  ['crypto', 'bitcoin-halving', 'החצייה של ביטקוין', 'מחזורים, היצע וביקוש', 'גל אברהם', '1581841064838-a470c740e8ee', 3, 2],
  ['crypto', 'stablecoins', 'מטבעות יציבים', 'איך הם שומרים על ערך', 'ניר כהן', '1617746652908-91e66c07499a', 8, 4],
  ['crypto', 'crypto-tax', 'מיסוי קריפטו בישראל', 'דיווח, רווחי הון ותיעוד', 'אפרת שמש', '1762291629616-3e2c044c79a0', 6, 9],
  ['trading', 'options-basics', 'אופציות: מבוא', 'קול, פוט ומה שביניהם', 'ברק לוי', '1653914900849-beb53df7f5ea', 4, 13],
  ['trading', 'swing-trading', 'מסחר סווינג', 'לתפוס מהלכים של ימים ושבועות', 'ליה אדרי', '1517462964-21fdcec3f25b', 9, 19],
  ['trading', 'market-structure', 'מבנה שוק', 'היצע, ביקוש וזרימת פקודות', 'צחי עמר', '1640531005390-38bd92755d6a', 7, 25],
  ['investing', 'dividends', 'מניות דיבידנד', 'הכנסה פסיבית מתיק השקעות', 'רינת שפירא', '1770244840393-2106b0bc460c', 5, 34],
  ['investing', 'value-investing', 'השקעות ערך', 'לקנות עסקים טובים במחיר הוגן', 'יגאל ברנר', '1645736593731-4eef033ac37a', 3, 41],
  ['investing', 'global-markets', 'שווקים גלובליים', 'להשקיע מעבר לגבולות', 'מירב אלון', '1667053508464-eb11b394df83', 8, 58],
  ['real-estate', 'renovation-flip', 'שיפוץ ומכירה', 'לזהות נכס עם פוטנציאל', 'גלית מימון', '1644718847151-fff2271484a1', 6, 66],
  ['real-estate', 'commercial', 'נדל"ן מסחרי', 'משרדים, חנויות ותשואות', 'שמעון עזרא', '1450133064473-71024230f91b', 4, 77],
  ['real-estate', 'property-management', 'ניהול נכסים', 'שוכרים, תחזוקה ותזרים', 'אורנה גבאי', '1738511980236-c670a95a3970', 9, 85],
  ['business', 'fundraising', 'גיוס הון', 'משקיעים, מצגת ותנאים', 'דורית קפלן', '1634510979979-4be6881d31bb', 7, 99],
  ['business', 'ecommerce', 'חנות אונליין', 'מהמוצר הראשון ועד המשלוח', 'עמית רביב', '1792273438976-b87cb6ca27cb', 5, 120],
  ['business', 'negotiation-business', 'משא ומתן עסקי', 'להגיע להסכם טוב לשני הצדדים', 'ורד הרשקוביץ', '1574526783053-c3afac70d448', 3, 2],
  ['marketing', 'paid-ads', 'פרסום ממומן', 'תקציב, קהלים ומדידה', 'שני בוזגלו', '1672794444732-e007954a177c', 8, 4],
  ['marketing', 'copywriting', 'כתיבה שמוכרת', 'מילים שמניעות לפעולה', 'נטע זילברמן', '1637325262485-5cf1abb98c05', 6, 9],
  ['marketing', 'storytelling', 'סטוריטלינג', 'סיפור שאנשים זוכרים', 'אלי ששון', '1776781205743-33b4c1106adc', 4, 13],
  ['ai', 'prompt-writing', 'כתיבת פרומפטים', 'לקבל תשובות טובות יותר', 'מורן אזולאי', '1714462396045-48a03fb2d0c4', 9, 19],
  ['ai', 'ai-content', 'יצירת תוכן עם AI', 'טקסט, תמונה ווידאו', 'לירון שחם', '1714617006524-13c7bf829893', 7, 25],
  ['ai', 'no-code', 'כלים בלי קוד', 'לבנות מוצר בלי מתכנת', 'יהודה פרלמן', '1605980776566-0486c3ac7617', 5, 34],
  ['mindset', 'focus', 'מיקוד עמוק', 'לעבוד בלי הסחות', 'אביגיל רון', '1642290687545-8ab7e6002472', 3, 41],
  ['mindset', 'resilience', 'חוסן מנטלי', 'לקום אחרי נפילה', 'חיים גרוס', '1584119164246-461d43e9bab3', 8, 58],
  ['mindset', 'public-speaking', 'דיבור מול קהל', 'ביטחון על הבמה', 'טליה ויס', '1600481176431-47ad2ab2745d', 6, 66],
  ['money', 'debt-free', 'לצאת מחובות', 'תוכנית יציאה צעד אחר צעד', 'שלומי יוסף', '1596580817363-a4a8f67d4bc8', 4, 77],
  ['money', 'family-finance', 'כלכלת המשפחה', 'החלטות כסף משותפות', 'רוני אשר', '1764017884272-243668beec78', 9, 85],
  ['money', 'emergency-fund', 'קרן חירום', 'שקט כלכלי לימים קשים', 'זיו מלכה', '1768398222507-9f551fa0e9e8', 7, 99],
  ['career', 'job-interview', 'ראיון עבודה', 'להתכונן ולבלוט', 'נגה פלד', '1535579710123-3c0f261c474e', 5, 120],
  ['career', 'linkedin', 'לינקדאין שעובד', 'פרופיל, רשת והזדמנויות', 'עוז קדוש', '1613379171002-3610ae01cf4a', 3, 2],
  ['career', 'freelance', 'להיות פרילנסר', 'לקוחות, תמחור וחופש', 'מאיר טייב', '1793416615935-75d4ef46af06', 8, 4],
  ['career', 'leadership', 'מנהיגות ראשונה', 'לנהל אנשים בפעם הראשונה', 'יערה דגן', '1587980876477-ea92e0191fd6', 6, 9],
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
