# Contains the Chrome build that this exact Puppeteer version expects. Keep the tag
# equal to the "puppeteer" version in package.json (a test checks this).
FROM ghcr.io/puppeteer/puppeteer:26.3.0

USER root
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY apps/web/package.json ./apps/web/
COPY packages/core/package.json ./packages/core/
COPY packages/database/package.json ./packages/database/
COPY packages/worker/package.json ./packages/worker/
# --ignore-scripts: Chrome is in the image, and the Prisma client is generated below.
RUN npm ci --ignore-scripts -w packages/worker -w packages/core -w packages/database --include-workspace-root
COPY packages ./packages
RUN npm run db:generate

ENV NODE_ENV=production
USER pptruser
WORKDIR /app/packages/worker
CMD ["node", "--import", "tsx", "src/index.ts"]
