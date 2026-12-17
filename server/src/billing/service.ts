import type { CancellationChannel, Prisma, Subscription, SubscriptionStatus } from '@prisma/client'
import { track } from '../analytics.ts'
import { auditSystem } from '../audit.ts'
import { isUniqueViolation, prisma } from '../db.ts'
import { HttpError } from '../http.ts'
import { notify } from '../notify.ts'
import { billingProvider, newCheckoutId, providerByName, type ProviderEvent } from './provider.ts'

// Subscription state machine (spec 05 "מנוי וחיוב"):
// PENDING_PAYMENT -> ACTIVE -> (RENEWAL_FAILED | CANCEL_REQUESTED) -> ENDED, any paid state -> REFUNDED.
// Webhooks are idempotent (unique provider + event id) and safe out of order (an event older than the
// last applied one is stored but not applied).

const MONTH_MS = 30 * 24 * 3600_000

export async function launchSettings() {
  return prisma.launchSettings.upsert({
    where: { id: 1 },
    create: { id: 1, launchAt: new Date('2026-12-28T18:00:00Z') },
    update: {},
  })
}

export async function startCheckout(user: { id: string; hasAccess: boolean }): Promise<{ redirectUrl: string }> {
  const settings = await launchSettings()
  if (settings.state !== 'SALE_OPEN') throw new HttpError(409, 'ההרשמה עדיין לא פתוחה')
  if (user.hasAccess) throw new HttpError(409, 'המנוי שלך כבר פעיל')
  const provider = billingProvider()
  const checkoutId = newCheckoutId()
  const customer = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { fullName: true, email: true, phone: true } })
  const sub = await prisma.subscription.create({
    data: { userId: user.id, status: 'PENDING_PAYMENT', provider: provider.name, providerCheckoutId: checkoutId, priceAgorot: settings.priceAgorot },
  })
  const out = await provider.createCheckout({ checkoutId, userId: user.id, priceAgorot: settings.priceAgorot, currency: settings.currency, customer })
  // Keep the provider's process ids: the payment callback must match them.
  if (out.providerData && Object.keys(out.providerData).length) {
    await prisma.subscription.update({ where: { id: sub.id }, data: { providerData: out.providerData } })
  }
  await track('checkout_started', { userId: user.id })
  return { redirectUrl: out.redirectUrl }
}

type Transition = {
  status: SubscriptionStatus
  data: Prisma.SubscriptionUpdateInput
  notice?: { kind: string; title: string; body: string; link: string }
  metric?: 'payment_verified' | 'renewal'
}

function transition(sub: Subscription, ev: ProviderEvent): Transition | string {
  const periodEnd = ev.periodEnd ?? new Date(ev.occurredAt.getTime() + MONTH_MS)
  switch (ev.type) {
    case 'payment_succeeded':
      if (sub.status === 'REFUNDED') return 'already refunded'
      return {
        status: 'ACTIVE',
        data: {
          currentPeriodStart: ev.occurredAt,
          currentPeriodEnd: periodEnd,
          accessEndsAt: null,
          providerSubscriptionId: ev.providerSubscriptionId ?? sub.providerSubscriptionId,
          ...(ev.providerData ? { providerData: { ...((sub.providerData as Prisma.InputJsonObject | null) ?? {}), ...ev.providerData } } : {}),
        },
        notice: { kind: 'billing.welcome', title: 'ברוכים הבאים למועדון', body: 'התשלום אושר והמנוי פעיל. כל המסלולים והשיעורים פתוחים לך.', link: '/app' },
        metric: sub.status === 'PENDING_PAYMENT' ? 'payment_verified' : undefined,
      }
    case 'payment_failed':
      if (sub.status !== 'PENDING_PAYMENT') return 'not pending'
      return {
        status: 'PENDING_PAYMENT',
        data: {},
        notice: { kind: 'billing.payment_failed', title: 'התשלום לא עבר', body: 'אפשר לנסות שוב מעמוד ההצטרפות.', link: '/app/subscribe' },
      }
    case 'renewal_succeeded':
      if (sub.status === 'REFUNDED' || sub.status === 'ENDED') return `cannot renew from ${sub.status}`
      return {
        status: sub.status === 'CANCEL_REQUESTED' ? 'CANCEL_REQUESTED' : 'ACTIVE',
        data: { currentPeriodStart: ev.occurredAt, currentPeriodEnd: periodEnd },
        metric: 'renewal',
      }
    case 'renewal_failed':
      if (sub.status !== 'ACTIVE') return `not active (${sub.status})`
      return {
        status: 'RENEWAL_FAILED',
        data: {},
        notice: { kind: 'billing.renewal_failed', title: 'החידוש החודשי לא עבר', body: 'כדי לשמור על הגישה, עדכנו את אמצעי התשלום אצל ספק הסליקה.', link: '/app/me/membership' },
      }
    case 'renewal_cancelled':
      if (sub.status !== 'ACTIVE' && sub.status !== 'RENEWAL_FAILED') return `not cancellable (${sub.status})`
      return {
        status: 'CANCEL_REQUESTED',
        data: { renewalStoppedAt: ev.occurredAt, accessEndsAt: sub.currentPeriodEnd ?? ev.occurredAt },
      }
    case 'subscription_ended':
      if (sub.status === 'REFUNDED' || sub.status === 'ENDED') return 'already ended'
      return {
        status: 'ENDED',
        data: { accessEndsAt: ev.occurredAt },
        notice: { kind: 'billing.ended', title: 'המנוי הסתיים', body: 'תמיד אפשר לחזור. הדלת פתוחה.', link: '/app/subscribe' },
      }
    case 'unrecognised':
      return 'unrecognised provider payload (stored for staff)'
    case 'refunded':
      return {
        status: 'REFUNDED',
        data: { accessEndsAt: ev.occurredAt },
        notice: { kind: 'billing.refunded', title: 'בוצע החזר', body: 'ההחזר בוצע והגישה למועדון נסגרה.', link: '/app/me/membership' },
      }
  }
}

export type WebhookResult = { duplicate: boolean; applied: boolean; note?: string }

/** The one entry point for every provider event, real or sandbox. */
export async function applyProviderEvent(providerName: string, ev: ProviderEvent, payload: Prisma.InputJsonValue): Promise<WebhookResult> {
  let after: { userId: string; transition: Transition; subscriptionId: string } | null = null
  let result: WebhookResult
  try {
    result = await prisma.$transaction(async (tx) => {
      const record = await tx.billingEvent.create({
        data: {
          provider: providerName,
          providerEventId: ev.id,
          type: ev.type,
          occurredAt: ev.occurredAt,
          amountAgorot: ev.amountAgorot ?? null,
          payload,
        },
      })
      const or: Prisma.SubscriptionWhereInput[] = []
      if (ev.checkoutId) or.push({ providerCheckoutId: ev.checkoutId })
      if (ev.providerSubscriptionId) or.push({ providerSubscriptionId: ev.providerSubscriptionId })
      const sub = or.length ? await tx.subscription.findFirst({ where: { provider: providerName, OR: or } }) : null
      const mark = (applied: boolean, note?: string) =>
        tx.billingEvent.update({ where: { id: record.id }, data: { applied, note, subscriptionId: sub?.id, userId: sub?.userId } })
      if (!sub) {
        await mark(false, 'no matching subscription')
        return { duplicate: false, applied: false, note: 'no matching subscription' }
      }
      // Lock the row so two events for one subscription apply one after the other.
      await tx.$executeRaw`SELECT 1 FROM "Subscription" WHERE id = ${sub.id} FOR UPDATE`
      const fresh = await tx.subscription.findUniqueOrThrow({ where: { id: sub.id } })
      if (fresh.lastEventAt && ev.occurredAt <= fresh.lastEventAt) {
        await mark(false, 'older than the last applied event')
        return { duplicate: false, applied: false, note: 'stale' }
      }
      const t = transition(fresh, ev)
      if (typeof t === 'string') {
        await tx.subscription.update({ where: { id: fresh.id }, data: { lastEventAt: ev.occurredAt } })
        await mark(false, t)
        return { duplicate: false, applied: false, note: t }
      }
      await tx.subscription.update({ where: { id: fresh.id }, data: { ...t.data, status: t.status, lastEventAt: ev.occurredAt } })
      await mark(true)
      after = { userId: fresh.userId, transition: t, subscriptionId: fresh.id }
      return { duplicate: false, applied: true }
    })
  } catch (err) {
    if (isUniqueViolation(err)) return { duplicate: true, applied: false }
    throw err
  }
  if (after) {
    const { userId, transition: t, subscriptionId } = after as { userId: string; transition: Transition; subscriptionId: string }
    if (t.notice) await notify({ userId, ...t.notice, dedupeKey: `billing:${providerName}:${ev.id}`, email: true })
    if (t.metric) await track(t.metric, { userId })
    await auditSystem(`billing.${ev.type}`, 'Subscription', subscriptionId, { status: t.status })
  }
  return result
}

const CANCELLABLE: SubscriptionStatus[] = ['ACTIVE', 'RENEWAL_FAILED']

/** Stops renewal now; access stays until the end of the paid period (policy END_OF_PERIOD). */
async function stopRenewal(sub: Subscription): Promise<Date> {
  // The provider the subscription was made with (the current one can differ). Throws if it refuses.
  await providerByName(sub.provider).cancelRenewal(sub)
  const settings = await launchSettings()
  const endsAt = settings.cancelPolicy === 'IMMEDIATE' ? new Date() : (sub.currentPeriodEnd ?? new Date())
  const now = new Date()
  await prisma.subscription.update({
    where: { id: sub.id },
    data: { status: endsAt <= now ? 'ENDED' : 'CANCEL_REQUESTED', renewalStoppedAt: now, accessEndsAt: endsAt },
  })
  return endsAt
}

export async function currentSubscription(userId: string): Promise<Subscription | null> {
  return prisma.subscription.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } })
}

/** From the account page (the member is signed in): processed at once. */
/**
 * From the account: a request to the support team, which talks to the member and then processes it
 * (the law gives 3 business days). One open request per member: a second one returns the first.
 */
export async function requestCancelFromAccount(userId: string, reason: string | null): Promise<{ requestId: string; createdAt: Date }> {
  const sub = await currentSubscription(userId)
  if (!sub || !CANCELLABLE.includes(sub.status)) throw new HttpError(409, 'אין מנוי פעיל לביטול')
  const open = await prisma.cancellationRequest.findFirst({ where: { userId, status: 'RECEIVED' }, orderBy: { createdAt: 'desc' } })
  if (open) return { requestId: open.id, createdAt: open.createdAt }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
  const req = await prisma.cancellationRequest.create({
    data: { userId, subscriptionId: sub.id, email: user?.email ?? null, channel: 'ACCOUNT', status: 'RECEIVED', reason },
  })
  await notify({
    userId,
    kind: 'billing.cancel_received',
    title: 'בקשת הביטול התקבלה',
    body: 'נציג מהצוות יחזור אליך בקרוב. הבקשה תטופל תוך 3 ימי עסקים לכל המאוחר.',
    link: '/app/me/membership',
    dedupeKey: `cancel:${req.id}`,
    email: true,
  })
  await track('cancel_requested', { userId })
  return { requestId: req.id, createdAt: req.createdAt }
}

/** Instant stop of the renewal (kept for support tools). */
export async function cancelFromAccount(userId: string, reason: string | null): Promise<{ effectiveEndAt: Date }> {
  const sub = await currentSubscription(userId)
  if (!sub || !CANCELLABLE.includes(sub.status)) throw new HttpError(409, 'אין מנוי פעיל לביטול')
  const effectiveEndAt = await stopRenewal(sub)
  const req = await prisma.cancellationRequest.create({
    data: { userId, subscriptionId: sub.id, channel: 'ACCOUNT', status: 'PROCESSED', reason, effectiveEndAt, processedAt: new Date() },
  })
  await notify({
    userId,
    kind: 'billing.cancel_confirmed',
    title: 'קיבלנו את בקשת הביטול',
    body: 'החידוש החודשי הופסק. הגישה נשארת פתוחה עד סוף התקופה ששולמה.',
    link: '/app/me/membership',
    dedupeKey: `cancel:${req.id}`,
    email: true,
  })
  await track('cancel_requested', { userId })
  return { effectiveEndAt }
}

/**
 * From the public cancellation link (no sign-in). Stored as RECEIVED for the support team, and the
 * answer is the same whether or not the address has a subscription (no account discovery).
 */
export async function cancelFromPublicLink(email: string, reason: string | null, channel: CancellationChannel = 'PUBLIC_LINK'): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  const sub = user ? await currentSubscription(user.id) : null
  const req = await prisma.cancellationRequest.create({
    data: { userId: user?.id ?? null, subscriptionId: sub?.id ?? null, email, channel, status: 'RECEIVED', reason },
  })
  if (user) {
    await notify({
      userId: user.id,
      kind: 'billing.cancel_received',
      title: 'בקשת הביטול התקבלה',
      body: 'צוות התמיכה יטפל בבקשה ויעדכן אותך במייל.',
      link: '/app/me/membership',
      dedupeKey: `cancel:${req.id}`,
      email: true,
    })
    await track('cancel_requested', { userId: user.id })
  }
}

/** Support processes a RECEIVED request. */
export async function processCancellation(requestId: string): Promise<{ effectiveEndAt: Date | null }> {
  const req = await prisma.cancellationRequest.findUnique({ where: { id: requestId } })
  if (!req) throw new HttpError(404, 'הבקשה לא נמצאה')
  if (req.status !== 'RECEIVED') throw new HttpError(409, 'הבקשה כבר טופלה')
  const sub = req.subscriptionId ? await prisma.subscription.findUnique({ where: { id: req.subscriptionId } }) : null
  const effectiveEndAt = sub && CANCELLABLE.includes(sub.status) ? await stopRenewal(sub) : null
  await prisma.cancellationRequest.update({ where: { id: req.id }, data: { status: 'PROCESSED', processedAt: new Date(), effectiveEndAt } })
  if (req.userId) {
    await notify({
      userId: req.userId,
      kind: 'billing.cancel_confirmed',
      title: 'הביטול טופל',
      body: effectiveEndAt ? 'החידוש החודשי הופסק. הגישה נשארת פתוחה עד סוף התקופה ששולמה.' : 'לא נמצא מנוי פעיל לחשבון.',
      link: '/app/me/membership',
      dedupeKey: `cancel:${req.id}:processed`,
      email: true,
    })
  }
  return { effectiveEndAt }
}
