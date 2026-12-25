FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS builder
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
COPY packages/core/package.json ./packages/core/
COPY packages/database/package.json ./packages/database/
COPY packages/worker/package.json ./packages/worker/
# The Prisma client is generated below, once the schema is there.
RUN npm ci --ignore-scripts -w apps/web -w packages/core -w packages/database --include-workspace-root
COPY . .
# "prisma version" fetches the migration engine, so the migrate image starts without a download.
RUN apk add --no-cache openssl && cd packages/database && npx prisma version
RUN npm run db:generate && BUILD_STANDALONE=1 npm run build

# Applies the database migrations and exits. Used by docker-compose.yml.
FROM builder AS migrate
CMD ["npm", "run", "db:deploy"]

FROM base AS runner
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
CMD ["node", "apps/web/server.js"]
