#!/bin/sh
# Nightly backup at about 03:15 Riyadh time (00:15 UTC): a database dump and the uploads added or changed in the
# last two days, saved in ./backups on the host. Files older than KEEP_DAYS are removed from ./backups.
# Restore: see README ("Backups").
while :; do
  now=$(date -u +%H%M)
  if [ "$now" -ge 0015 ] && [ "$now" -lt 0030 ]; then
    d=$(date -u +%F)
    if pg_dump -h db -U bynh -d bynh --format=custom --no-owner -f "/backups/db-$d.dump"; then
      since=$(date -u -d "@$(( $(date +%s) - 172800 ))" +%F)
      tar -C /uploads -czf "/backups/uploads-$d.tgz" --newer-mtime="$since" . 2>/dev/null || true
      find /backups -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tgz' \) -mtime "+${KEEP_DAYS:-14}" -delete
      echo "backup done: db-$d.dump"
    else
      echo "BACKUP FAILED $d"
    fi
    sleep 1200
  else
    sleep 300
  fi
done
