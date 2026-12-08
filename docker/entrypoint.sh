#!/bin/sh
# App container start: prepare the database and files, then run the server as the unprivileged `node` user.
set -eu
cd /app
log() { echo "[bynh] $*"; }
as_node() { setpriv --reuid=node --regid=node --init-groups "$@"; }

if [ "${#APP_SECRET}" -lt 32 ]; then
  log "ERROR: APP_SECRET is missing or too short. Put one in .env (openssl rand -base64 48) and run: docker compose up -d"
  exit 1
fi

# 1. files: uploads volume writable by the app; static files shared with nginx
chown node:node "$UPLOAD_DIR"
#    Never a moment without them: Next's files have unique (hashed) names, so the new build's are added beside the old ones
#    (pages cached before this start still find theirs) and files untouched for 30 days are pruned; public/ is copied to a
#    new folder and swapped in.
if [ -d /srv/static ]; then
  mkdir -p /srv/static/next
  cp -r .next/static/. /srv/static/next/
  find /srv/static/next -type f -mtime +30 -delete 2>/dev/null || true
  rm -rf /srv/static/public.new /srv/static/public.old
  cp -r public /srv/static/public.new
  [ -d /srv/static/public ] && mv /srv/static/public /srv/static/public.old
  mv /srv/static/public.new /srv/static/public
  rm -rf /srv/static/public.old
fi

# 2. database: wait, migrate, lock down (RLS + grants), all idempotent
db_up() { node -e "const s=require('postgres')(process.env.DATABASE_URL,{max:1,connect_timeout:3});s\`select 1\`.then(()=>process.exit(0),()=>process.exit(1))"; }
for i in $(seq 1 60); do db_up && break; log "waiting for the database…"; sleep 2; done
as_node npm run -s db:migrate

# 3. first start only: posts + SEO from the live WordPress (records; media: see README), bootstrap admin
if [ "$(as_node npx tsx scripts/db-count.ts posts)" = "0" ] && [ "${IMPORT_ON_FIRST_START:-1}" = "1" ]; then
  log "empty database → importing posts from ${WP_API_URL:-https://bynh.sa/wp-json/wp/v2}"
  as_node npx tsx scripts/import-wp.ts --no-download || log "WARNING: import failed (is the old WordPress reachable?) — run it later: docker compose exec app npm run import:wp -- --no-download"
fi
if [ -n "${ADMIN_BOOTSTRAP_USER:-}" ] && [ "$(as_node npx tsx scripts/db-count.ts users)" = "0" ]; then
  log "creating the first admin '${ADMIN_BOOTSTRAP_USER}' (temporary password below — sign in right away and change it)"
  as_node npx tsx scripts/create-admin.ts "$ADMIN_BOOTSTRAP_USER" "${ADMIN_BOOTSTRAP_NAME:-Admin}" admin
fi

# 4. in the background: WebP copies of new images (only what's missing)
( as_node npm run -s media:webp || true ) &

# 5. in the background, while the old WordPress is still edited: article sync at start and every WP_SYNC_HOURS (default 6)
#    hours; new posts, posts edited on WordPress (unless edited in the dashboard), posts the live site now redirects.
#    WP_SYNC=0 turns it off: do that once WordPress is switched off (go-live). WP_SYNC_HOURS=0: at start only.
if [ "${WP_SYNC:-1}" = "1" ]; then
  (
    sleep 30
    while :; do
      log "article sync from ${WP_API_URL:-https://bynh.sa/wp-json/wp/v2}"
      as_node npx tsx scripts/import-wp.ts --no-download --sync || log "WARNING: article sync failed (is WordPress reachable?)"
      h="${WP_SYNC_HOURS:-6}"
      [ "$h" -gt 0 ] 2>/dev/null || break
      sleep $((h * 3600))
    done
  ) &
fi

# 6. the server (analytics rollups + retention run inside it every hour)
log "starting"
exec setpriv --reuid=node --regid=node --init-groups node node_modules/next/dist/bin/next start -H 0.0.0.0 -p 3000
