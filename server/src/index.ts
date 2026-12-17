import cookieParser from 'cookie-parser'
import express from 'express'
import helmet from 'helmet'
import { loadViewer, requireAdminArea } from './auth/guards.ts'
import { prisma } from './db.ts'
import { env } from './env.ts'
import { errorHandler, originGuard } from './http.ts'
import { attachRealtime } from './realtime.ts'
import { router as accountRouter } from './routes/account.ts'
import { adminRouter as adminArticlesRouter, router as articlesRouter } from './routes/articles.ts'
import { router as adminContentRouter } from './routes/admin/content.ts'
import { router as adminOpsRouter } from './routes/admin/ops.ts'
import { router as authRouter } from './routes/auth.ts'
import { router as billingRouter } from './routes/billing.ts'
import { router as communityRouter } from './routes/community.ts'
import { router as bunnyRouter } from './routes/bunny.ts'
import { router as learnRouter } from './routes/learn.ts'
import { router as marketRouter } from './routes/market.ts'
import { router as mediaRouter } from './routes/media.ts'
import { router as mentoringRouter } from './routes/mentoring.ts'
import { router as profileRouter } from './routes/profile.ts'
import { router as publicRouter } from './routes/public.ts'
import { adminRouter as adminReelsRouter, router as reelsRouter } from './routes/reels.ts'

const app = express()
// Two proxies in production (host Caddy, web Caddy), both on private addresses.
app.set('trust proxy', 'loopback, linklocal, uniquelocal')
app.disable('x-powered-by')
// The web container's Caddy sets the page CSP; the API only answers JSON and playlists.
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-origin' } }))
// Webhooks need the exact bytes for the signature check.
app.use('/api/webhooks', express.raw({ type: '*/*', limit: '1mb' }))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(originGuard)
app.use('/api', loadViewer)

app.get('/api/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`
  res.json({ ok: true })
})

app.use('/api', mediaRouter)
app.use('/api', publicRouter)
app.use('/api', authRouter)
app.use('/api', billingRouter)
app.use('/api', bunnyRouter)
app.use('/api', learnRouter)
app.use('/api', communityRouter)
app.use('/api', marketRouter)
app.use('/api', mentoringRouter)
app.use('/api', accountRouter)
app.use('/api', profileRouter)
app.use('/api', articlesRouter)
app.use('/api', reelsRouter)
app.use('/api/admin', requireAdminArea, adminOpsRouter)
app.use('/api/admin', requireAdminArea, adminContentRouter)
app.use('/api/admin', requireAdminArea, adminArticlesRouter)
app.use('/api/admin', requireAdminArea, adminReelsRouter)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'לא נמצא' })
})
app.use(errorHandler)

const server = app.listen(env.PORT, () => {
  console.log(`API listening on :${env.PORT}`)
})
attachRealtime(server)
