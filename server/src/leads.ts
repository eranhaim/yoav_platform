import { z } from 'zod'
import { prisma } from './db.ts'

// Shared input rules for people: e-mail, Israeli phone, campaign attribution.

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/** Israeli phone to the local form 05XXXXXXXX (also landlines 0X...). Returns null when invalid. */
export function normalizePhone(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, '')
  if (digits.startsWith('+972')) digits = `0${digits.slice(4)}`
  else if (digits.startsWith('972')) digits = `0${digits.slice(3)}`
  digits = digits.replace(/\D/g, '')
  if (/^05\d{8}$/.test(digits) || /^0[2-9]\d{7}$/.test(digits) || /^07\d{8}$/.test(digits)) return digits
  return null
}

export const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .transform((value, ctx) => {
    const phone = normalizePhone(value)
    if (!phone) {
      ctx.addIssue({ code: 'custom', message: 'מספר טלפון לא תקין' })
      return z.NEVER
    }
    return phone
  })

const short = z.string().trim().max(200).optional()
export const attributionSchema = z.object({
  utmSource: short,
  utmMedium: short,
  utmCampaign: short,
  utmContent: short,
  utmTerm: short,
  referrer: z.string().trim().max(500).optional(),
  landingPath: z.string().trim().max(300).optional(),
  ref: z.string().trim().max(60).optional(),
})
export type Attribution = z.infer<typeof attributionSchema>

/** First touch only: an existing attribution is never overwritten. */
export async function saveAttribution(owner: { leadId: string } | { userId: string }, a: Attribution | undefined): Promise<void> {
  if (!a) return
  const { ref, ...utm } = a
  const hasUtm = Object.values(utm).some(Boolean)
  if (hasUtm) {
    await prisma.campaignAttribution.createMany({ data: [{ ...owner, ...utm }], skipDuplicates: true })
  }
  if (ref) {
    await prisma.referralAttribution.createMany({ data: [{ ...owner, code: ref }], skipDuplicates: true })
  }
}
