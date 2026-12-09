# syntax=docker/dockerfile:1
# One image for the API and the video worker (the worker needs ffmpeg).

# ---------- Build (Prisma client + TypeScript -> dist/) ----------
FROM node:26-slim AS build
WORKDIR /app
# openssl: Prisma detects the OpenSSL version to pick its query engine.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY prisma ./prisma
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---------- Runtime ----------
FROM node:26-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
# ffmpeg: HLS transcoding in the worker. openssl: Prisma.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist

# Run as the unprivileged "node" user from the base image.
USER node
EXPOSE 4100
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4100/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Schema sync (refuses changes that lose data), idempotent seed, then the API.
CMD ["sh", "-c", "npx prisma db push --skip-generate && node dist/seed.js && exec node --enable-source-maps dist/index.js"]
