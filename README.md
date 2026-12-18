# הבריחה מהמטריקס — learning club platform

Hebrew (RTL), mobile-first subscription club: courses (track → module → lesson) with HLS video,
weekly live Zoom classes, community rooms, paid 1:1 mentoring requests, and an admin area.

| Part | Stack |
|---|---|
| `server/` | Node 26, Express 5, TypeScript, Prisma 6 + PostgreSQL, Zod 4 |
| `server/src/worker.ts` | Video transcoding (ffmpeg → HLS 1080/720/480), subscription expiry, event reminders, e-mail outbox |
| `client/` | React 19, React Router, Vite, three.js (course intro), hls.js, plain CSS design tokens. Two bundles: the member app (`src/app`) and the back office (`src/admin`) |
| Storage | Vultr Object Storage (S3), private bucket, presigned URLs |

## Local development

Requirements: Node 24+, Docker (for PostgreSQL), ffmpeg (only for the worker).

```bash
cp .env.example .env            # fill in the values; uncomment the local DATABASE_URL
docker run -d --name yoav-dev-pg -p 127.0.0.1:5546:5432 \
  -e POSTGRES_USER=yoav -e POSTGRES_PASSWORD=<local-db-password> -e POSTGRES_DB=yoav postgres:17-alpine

cd server && npm install
set -a && . ../.env && set +a && npx prisma db push && npm run seed
npm run dev                     # API on :4100
npm run worker:dev              # optional: video jobs, reminders, e-mail outbox

cd ../client && npm install
npx vite --port 5180            # http://localhost:5180 (proxies /api to :4100)
```

Bucket and CORS (once per origin list): `cd server && node --env-file=../.env src/scripts/bucket-setup.ts http://localhost:5180`

## Production

```bash
git clone https://github.com/eranhaim/yoav_platform.git && cd yoav_platform
cp .env.example .env            # production values
docker compose up -d --build
```

- `web` listens on `127.0.0.1:${WEB_PORT}` only. The host's reverse proxy serves HTTPS and forwards there.
- The API container syncs the schema (`prisma db push`, refuses data loss) and runs the idempotent seed on start.
- Demo content (`[דמו]`) starts as DRAFT in production.
- Update: `git pull && docker compose up -d --build`.

## Product rules (from the spec)

- No pre-launch flow: anyone can make an account, subscribe and use the club. Roles are member, admin and creator.
- The monthly price and the cancel policy are set by an admin at `/admin/settings` (audited).
- One renewing plan. Billing goes through a provider adapter; webhooks are verified, idempotent and safe out of order.
  `BILLING_PROVIDER=test` is a sandbox with no real money and no card fields.
  `BILLING_PROVIDER=grow` uses Grow (`server/src/billing/grow.ts`): set `GROW_USER_ID` and `GROW_PAGE_CODE`, and give
  Grow the monthly-charge webhook address from `npm run grow:urls` (on the server:
  `docker compose exec api node dist/scripts/grow-urls.js`). The address holds a secret key: share it with Grow only.
- Zoom links are returned only after an eligibility check, from 30 minutes before the class.
- E-mail starts in rehearsal mode (`EMAIL_MODE=rehearsal`): it logs the subject only.
- Metrics are first-party events with no personal data.
