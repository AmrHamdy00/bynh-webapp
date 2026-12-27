#!/bin/sh
# Nightly backup at about 03:15 Riyadh time (00:15 UTC): a database dump, saved in
# ./backups on the host. Media is in S3 (use bucket versioning there). Dumps older than KEEP_DAYS are removed from ./backups.
# Restore: see README ("Backups").
while :; do
  now=$(date -u +%H%M)
  if [ "$now" -ge 0015 ] && [ "$now" -lt 0030 ]; then
    d=$(date -u +%F)
    if pg_dump -h db -U bynh -d bynh --format=custom --no-owner -f "/backups/db-$d.dump"; then
      find /backups -maxdepth 1 -type f -name 'db-*.dump' -mtime "+${KEEP_DAYS:-14}" -delete
      echo "backup done: db-$d.dump"
    else
      echo "BACKUP FAILED $d"
    fi
    sleep 1200
  else
    sleep 300
  fi
done
