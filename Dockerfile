# bynh.sa web app (Next.js). Built without a database; docker/entrypoint.sh does the rest at start.
#   docker compose build app
FROM node:22.21-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false
WORKDIR /app

# ── dependencies (dev ones too: migrations, the importer and the maintenance scripts run with tsx/drizzle-kit) ──
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ── build ──
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# no database during an image build: data functions return empty here (lib/db/cache.ts)
RUN BUILD_WITHOUT_DB=1 npm run build \
 # …and the pages prerendered without data are dropped, so the server renders them from the real database
 && find .next/server/app -type f \( -name '*.html' -o -name '*.rsc' -o -name '*.meta' -o -name '*.body' \) ! -path '*_not-found*' -delete \
 && rm -rf .next/cache

# ── runtime ──
FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 UPLOAD_DIR=/var/lib/bynh/uploads TRUST_PROXY=1
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /var/lib/bynh/uploads /srv/static && chown node:node /var/lib/bynh/uploads /app/.next
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=180s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/app/docker/entrypoint.sh"]
