#!/bin/sh
# Start command of Dockerfile.staging (the image the GitHub "Deploy staging" pipeline builds): database migrations, the
# WordPress article sync in the background, then the server. Nothing here can stop the site from starting.
#
#   WP_SYNC=1 (default)        sync articles from WordPress at every start and then every WP_SYNC_HOURS hours (default 6):
#                              new posts, posts edited on WordPress (unless edited in the dashboard), and posts the live site
#                              now redirects (see scripts/import-wp.ts --sync)
#   WP_SYNC=0                  no sync: set this once WordPress is switched off (go-live)
#   WP_SYNC_HOURS=0            sync at start only
#   RUN_MIGRATIONS=1 (default) apply database migrations before the server starts (idempotent)
set -u
cd /app
log() { echo "[bynh] $*"; }

if [ "${RUN_MIGRATIONS:-1}" = "1" ]; then
  npm run -s db:migrate || log "WARNING: database migrations failed, starting anyway: check DATABASE_URL and the database"
fi

if [ "${WP_SYNC:-1}" = "1" ]; then
  (
    sleep 30                                             # the server first
    while :; do
      log "article sync from ${WP_API_URL:-https://bynh.sa/wp-json/wp/v2}"
      npx tsx scripts/import-wp.ts --no-download --sync || log "WARNING: article sync failed (is WordPress reachable?)"
      h="${WP_SYNC_HOURS:-6}"
      [ "$h" -gt 0 ] 2>/dev/null || break
      sleep $((h * 3600))
    done
  ) &
fi

exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p 3000
