#!/usr/bin/env bash
# Nightly backup (cron: 15 3 * * * /opt/bynh-web/scripts/backup.sh): database dump, keeps 14 days.
# Media is in S3: turn on versioning on the bucket.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env.production; set +a
DEST="${BACKUP_DIR:-/var/backups/bynh}"; STAMP="$(date +%F)"
mkdir -p "$DEST"
pg_dump --format=custom --no-owner "$DATABASE_URL" > "$DEST/db-$STAMP.dump"
find "$DEST" -type f -name 'db-*.dump' -mtime +14 -delete
echo "backup ok: $DEST/db-$STAMP.dump"
