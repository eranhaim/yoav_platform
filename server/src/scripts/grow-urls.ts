// Prints the webhook address to register with Grow for the monthly charges.
// The address holds a secret key: give it to Grow only, and do not post it anywhere else.
// Run on the server:  docker compose exec api node dist/scripts/grow-urls.js
// Run locally:        node --env-file=../.env src/scripts/grow-urls.ts
import { growRecurringPath } from '../billing/grow.ts'
import { env } from '../env.ts'

console.log(`${env.APP_URL.replace(/\/+$/, '')}${growRecurringPath()}`)
process.exit(0)
