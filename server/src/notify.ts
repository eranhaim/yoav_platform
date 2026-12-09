import { prisma } from './db.ts'

// Notifications: one in-app row, plus an optional e-mail row that the worker sends.
// Each send has a dedupe key (event + recipient), so a repeat never notifies twice.

export type NotifyInput = {
  userId: string
  /** For example "billing.payment_succeeded", "event.changed", "mentoring.status". */
  kind: string
  title: string
  body: string
  /** An in-app path, for example "/app/events". */
  link?: string
  /** Unique per business event and recipient, for example `event:${id}:v${version}:${userId}`. */
  dedupeKey: string
  /** Also send an e-mail (operational mail; marketing is separate and needs consent). */
  email?: boolean
}

export async function notify(input: NotifyInput): Promise<void> {
  const base = { userId: input.userId, kind: input.kind, title: input.title, body: input.body, link: input.link ?? null }
  await prisma.notification.createMany({
    data: [
      { ...base, channel: 'IN_APP', status: 'SENT', sentAt: new Date(), dedupeKey: input.dedupeKey },
      ...(input.email ? [{ ...base, channel: 'EMAIL' as const, status: 'PENDING' as const, dedupeKey: `${input.dedupeKey}:email` }] : []),
    ],
    skipDuplicates: true,
  })
}

/** Many recipients at once (for example, an event change to all active members). */
export async function notifyMany(userIds: string[], make: (userId: string) => NotifyInput): Promise<void> {
  for (let i = 0; i < userIds.length; i += 500) {
    const chunk = userIds.slice(i, i + 500)
    const inputs = chunk.map(make)
    await prisma.notification.createMany({
      data: inputs.flatMap((n) => {
        const base = { userId: n.userId, kind: n.kind, title: n.title, body: n.body, link: n.link ?? null }
        return [
          { ...base, channel: 'IN_APP' as const, status: 'SENT' as const, sentAt: new Date(), dedupeKey: n.dedupeKey },
          ...(n.email ? [{ ...base, channel: 'EMAIL' as const, status: 'PENDING' as const, dedupeKey: `${n.dedupeKey}:email` }] : []),
        ]
      }),
      skipDuplicates: true,
    })
  }
}

/** Ids of users whose subscription opens the club now (for broadcasts such as event changes). */
export async function activeMemberIds(): Promise<string[]> {
  const now = new Date()
  const grace = new Date(now.getTime() - 48 * 3600_000)
  const rows = await prisma.subscription.findMany({
    where: {
      OR: [
        { status: 'ACTIVE', OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: grace } }] },
        { status: 'CANCEL_REQUESTED', accessEndsAt: { gt: now } },
      ],
      user: { disabledAt: null },
    },
    select: { userId: true },
    distinct: ['userId'],
  })
  return rows.map((r) => r.userId)
}
