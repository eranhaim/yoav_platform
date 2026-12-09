import { prisma } from './db.ts'

// First-party funnel metrics (spec section 06 "מדדים"). Names are fixed so the dashboard can count them.
// Never pass contact details or personal content here.

export const METRICS = [
  'page_view',
  'teaser_cta',
  'lead_created',
  'checkout_started',
  'payment_verified',
  'first_login',
  'first_lesson_view',
  'event_join',
  'mentoring_requested',
  'week2_active',
  'renewal',
  'cancel_requested',
] as const
export type MetricName = (typeof METRICS)[number]

export async function track(
  name: MetricName,
  data: { userId?: string | null; anonId?: string | null; source?: string | null; path?: string | null } = {},
): Promise<void> {
  try {
    await prisma.analyticsEvent.create({
      data: {
        name,
        userId: data.userId ?? null,
        anonId: data.anonId?.slice(0, 64) ?? null,
        source: data.source?.slice(0, 120) ?? null,
        path: data.path?.slice(0, 200) ?? null,
      },
    })
  } catch (err) {
    // Metrics never break a user action.
    console.warn('metric failed', name, err instanceof Error ? err.message : err)
  }
}
