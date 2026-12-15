import { randomBytes, randomInt } from 'node:crypto'
import { prisma } from '../db.ts'
import { hashPassword } from '../auth/password.ts'
import { TERMS_VERSION } from '../routes/auth.ts'

// Test members for friends who try the club before launch.
// Each one gets an active subscription (provider "tester", price 0) for 30 days.
// The e-mail addresses use example.com: no real person gets our mail.
// Run: node dist/scripts/testers.js [count]   Remove all: node dist/scripts/testers.js --remove
// Remove them before launch.

const DOMAIN = 'example.com'
const PREFIX = 'tester'
const NAMES = ['נועה בודקת', 'איתי בודק', 'מאיה בודקת', 'עומר בודק', 'שירה בודקת', 'דניאל בודק']

function password(): string {
  // Easy to type, hard to guess: 4 letters + 4 digits + 4 letters.
  const letters = 'abcdefghjkmnpqrstuvwxyz'
  const pick = (n: number) => Array.from({ length: n }, () => letters[randomInt(letters.length)]).join('')
  return `${pick(4)}${String(randomInt(1000, 10000))}${pick(4)}`
}

async function remove() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: `${PREFIX}`, endsWith: `@${DOMAIN}` } }, select: { id: true } })
  await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } })
  console.log(`${users.length} test members removed`)
}

async function create(count: number) {
  const now = new Date()
  const end = new Date(now.getTime() + 30 * 86_400_000)
  const out: { email: string; password: string; name: string }[] = []
  for (let i = 0; i < count; i++) {
    const tag = randomBytes(2).toString('hex')
    const email = `${PREFIX}${i + 1}.${tag}@${DOMAIN}`
    const pw = password()
    const name = NAMES[i % NAMES.length]
    await prisma.user.create({
      data: {
        email,
        fullName: name,
        passwordHash: await hashPassword(pw),
        consents: { create: [{ kind: 'TERMS', granted: true, version: TERMS_VERSION, source: 'tester' }] },
        subscriptions: {
          create: { status: 'ACTIVE', provider: 'tester', priceAgorot: 0, currentPeriodStart: now, currentPeriodEnd: end },
        },
      },
    })
    out.push({ email, password: pw, name })
  }
  for (const u of out) console.log(`${u.name}\t${u.email}\t${u.password}`)
}

const arg = process.argv[2]
if (arg === '--remove') await remove()
else await create(Math.min(Math.max(Number(arg) || 3, 1), 6))
await prisma.$disconnect()
