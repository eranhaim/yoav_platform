import { z } from 'zod'

// Empty values in .env (KEY=) count as "not set".
const blankToUndefined = (value: unknown) => (value === '' ? undefined : value)
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional())
const withDefault = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema)

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4100),
  DATABASE_URL: z.string().min(1, 'is required'),
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters'),
  // The site's public address, for links in e-mails and the payment return address.
  APP_URL: withDefault(z.url().default('http://localhost:5173')),

  // The first admin. The seed creates (or updates the password of) this user on every start.
  ADMIN_EMAIL: optional(z.email()),
  ADMIN_PASSWORD: optional(z.string().min(8, 'must be at least 8 characters')),

  // Vultr Object Storage (S3-compatible). Video and file features stay off until all four are set.
  S3_ENDPOINT: optional(z.url()),
  S3_REGION: withDefault(z.string().default('us-east-1')),
  S3_ACCESS_KEY: optional(z.string()),
  S3_SECRET_KEY: optional(z.string()),
  S3_BUCKET: optional(z.string()),

  // Bunny Stream (video). When the library id, API key and CDN host are set, lesson videos go to Bunny.
  // BUNNY_STREAM_TOKEN_KEY is the library's CDN token authentication key; without it, playback URLs are unsigned.
  BUNNY_STREAM_LIBRARY_ID: optional(z.string().regex(/^\d+$/, 'digits only')),
  BUNNY_STREAM_API_KEY: optional(z.string()),
  BUNNY_STREAM_CDN_HOST: optional(z.string().regex(/^[a-z0-9.-]+$/i, 'a host name, without https://')),
  BUNNY_STREAM_TOKEN_KEY: optional(z.string()),

  // Payments. "test" is a built-in sandbox provider: no real money, same webhook path as a real one.
  // "grow" is Grow (formerly Meshulam). Its sandbox is https://sandbox.meshulam.co.il.
  BILLING_PROVIDER: withDefault(z.enum(['test', 'grow']).default('test')),
  BILLING_WEBHOOK_SECRET: z.string().min(16, 'must be at least 16 characters'),
  GROW_API_URL: withDefault(z.url().default('https://sandbox.meshulam.co.il')),
  GROW_USER_ID: optional(z.string().regex(/^[A-Za-z0-9]+$/, 'letters and digits only')),
  // The payment page set up in Grow for the monthly recurring charge (הוראת קבע).
  GROW_PAGE_CODE: optional(z.string().regex(/^[A-Za-z0-9]+$/, 'letters and digits only')),
  // Number of monthly charges, if Grow's recurring page needs one. Leave empty for open-ended.
  GROW_PAYMENT_NUM: optional(z.coerce.number().int().min(1).max(48)),

  // E-mail. "rehearsal" only logs (no addresses in the log); "live" sends through Resend.
  EMAIL_MODE: withDefault(z.enum(['rehearsal', 'live']).default('rehearsal')),
  RESEND_API_KEY: optional(z.string()),
  EMAIL_FROM: withDefault(z.string().default('הבריחה מהמטריקס <no-reply@example.com>')),

  // Video transcoding (worker): ffmpeg threads. The server is shared, so keep it small.
  TRANSCODE_THREADS: z.coerce.number().int().positive().default(2),
})

const parsed = schema
  .superRefine((v, ctx) => {
    if (v.BILLING_PROVIDER !== 'grow') return
    for (const key of ['GROW_USER_ID', 'GROW_PAGE_CODE'] as const) {
      if (!v[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'is required when BILLING_PROVIDER=grow' })
    }
    // Grow sends the payment result to APP_URL/api/webhooks/grow/..., so it must be a public HTTPS address.
    if (!v.APP_URL.startsWith('https://')) ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must be https:// when BILLING_PROVIDER=grow' })
  })
  .safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment configuration. Check your .env file:')
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')} ${issue.message}`)
  }
  process.exit(1)
}

export const env = parsed.data
export const isProduction = env.NODE_ENV === 'production'
