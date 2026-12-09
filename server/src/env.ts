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

  // Payments. "test" is a built-in sandbox provider: no real money, same signed-webhook path as a real one.
  BILLING_PROVIDER: withDefault(z.enum(['test']).default('test')),
  BILLING_WEBHOOK_SECRET: z.string().min(16, 'must be at least 16 characters'),

  // E-mail. "rehearsal" only logs (no addresses in the log); "live" sends through Resend.
  EMAIL_MODE: withDefault(z.enum(['rehearsal', 'live']).default('rehearsal')),
  RESEND_API_KEY: optional(z.string()),
  EMAIL_FROM: withDefault(z.string().default('הבריחה מהמטריקס <no-reply@example.com>')),

  // Video transcoding (worker): ffmpeg threads. The server is shared, so keep it small.
  TRANSCODE_THREADS: z.coerce.number().int().positive().default(2),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment configuration. Check your .env file:')
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')} ${issue.message}`)
  }
  process.exit(1)
}

export const env = parsed.data
export const isProduction = env.NODE_ENV === 'production'
