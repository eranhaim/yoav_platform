import { CreateBucketCommand, GetBucketCorsCommand, HeadBucketCommand, PutBucketCorsCommand } from '@aws-sdk/client-s3'
import { env } from '../env.ts'
import { requireClient } from '../storage.ts'

// Creates the private bucket (if missing) and sets the CORS rule the browser needs:
// direct uploads (signed PUT) from the admin, and HLS segments (signed GET) for the player.
// Run:  node --env-file=../.env src/scripts/bucket-setup.ts [extraOrigin ...]
// Prod: node dist/scripts/bucket-setup.js https://other-domain.example
// The bucket stays private: no ACL or policy changes here.

const bucket = env.S3_BUCKET
if (!bucket) {
  console.error('S3_BUCKET is not set.')
  process.exit(1)
}

const client = requireClient()
const origins = [...new Set([env.APP_URL, ...process.argv.slice(2)].map((o) => o.replace(/\/+$/, '')))]
for (const origin of origins) {
  if (!/^https?:\/\/[^/\s]+$/.test(origin)) {
    console.error(`Not an origin (scheme://host[:port]): ${origin}`)
    process.exit(1)
  }
}

let exists = true
try {
  await client.send(new HeadBucketCommand({ Bucket: bucket }))
} catch (err) {
  const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
  if (status === 404) exists = false
  else {
    console.error(`Cannot reach bucket ${bucket} (status ${status ?? 'unknown'}).`)
    process.exit(1)
  }
}

if (!exists) {
  await client.send(new CreateBucketCommand({ Bucket: bucket }))
  console.log(`Created bucket ${bucket} (private).`)
} else {
  console.log(`Bucket ${bucket} exists.`)
}

await client.send(
  new PutBucketCorsCommand({
    Bucket: bucket,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: origins,
          AllowedMethods: ['GET', 'PUT', 'HEAD'],
          AllowedHeaders: ['*'],
          ExposeHeaders: ['ETag'],
          MaxAgeSeconds: 3600,
        },
      ],
    },
  }),
)

const check = await client.send(new GetBucketCorsCommand({ Bucket: bucket }))
const applied = check.CORSRules?.flatMap((r) => r.AllowedOrigins ?? []) ?? []
console.log(`CORS origins: ${applied.join(', ')}`)
