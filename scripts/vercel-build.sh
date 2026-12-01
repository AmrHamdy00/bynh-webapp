#!/usr/bin/env bash
# Vercel build command (vercel.json). Safe to run on every deploy:
#   1. apply database migrations
#   2. first deploy only (empty database): import posts + SEO from the live WordPress (read-only, media stays on bynh.sa);
#      on staging (STAGING=1) every deploy also adds posts published on WordPress since (--only-new)
#   3. first deploy only: create the bootstrap admin from ADMIN_BOOTSTRAP_USER (temporary password printed in the build log;
#      first sign-in forces a new password + authenticator setup)
#   4. next build
set -euo pipefail
npx drizzle-kit migrate
npx tsx scripts/db-lockdown.ts   # RLS on every table, no grants to PUBLIC / Supabase anon+authenticated
COUNT=$(npx tsx scripts/db-count.ts posts)
if [ "$COUNT" = "0" ]; then
  echo "Empty database → importing from ${WP_API_URL:-https://bynh.sa/wp-json/wp/v2} (records only)"
  npx tsx scripts/import-wp.ts --no-download
elif [ "${STAGING:-}" = "1" ]; then
  # test copy: pick up posts published on the live WordPress since (existing rows untouched); never fail the build over it
  echo "Staging → adding new WordPress posts"
  npx tsx scripts/import-wp.ts --no-download --only-new || echo "WARN: WordPress not reachable, new posts not imported"
fi
if [ -n "${ADMIN_BOOTSTRAP_USER:-}" ]; then
  USERS=$(npx tsx scripts/db-count.ts users)
  if [ "$USERS" = "0" ]; then npx tsx scripts/create-admin.ts "$ADMIN_BOOTSTRAP_USER" "${ADMIN_BOOTSTRAP_NAME:-Admin}" admin; fi
fi
# staging convenience login (only acts when STAGING=1 and STAGING_ADMIN_PASSWORD is set)
npx tsx scripts/staging-admin.ts
npx next build
